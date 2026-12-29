<?php

namespace App;

use App\Models\User;
use Brick\Math\BigDecimal;
use Carbon\CarbonInterface;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CashShifts
{
    public static function query(object $workspace): Builder
    {
        return DB::table('cash_shifts')->where('cash_shifts.tenant_id', $workspace->tenant_id)
            ->where('cash_shifts.branch_id', $workspace->branch_id);
    }

    public static function canClose(User $actor, object $shift): bool
    {
        return (int) $shift->cashier_user_id === (int) $actor->getKey() || ShopExpenses::canManage($actor, $shift->tenant_id);
    }

    /** @param array{branch_id: int, date: string, idempotency_key: string, amount: string} $input */
    public static function open(object $workspace, User $actor, array $input): string
    {
        if ((int) $input['branch_id'] !== (int) $workspace->branch_id) {
            throw ValidationException::withMessages(['branch_id' => __('cash_shifts.branch_changed')]);
        }

        return DB::transaction(function () use ($workspace, $actor, $input): string {
            SalesInvoices::lockWorkspace($workspace, $actor);
            $opening = Money::decimal($input['amount']);
            $recorded = DB::table('cash_shifts')->where('tenant_id', $workspace->tenant_id)->where('opening_key', $input['idempotency_key'])->first();
            if ($recorded !== null) {
                if ((int) $recorded->branch_id !== (int) $workspace->branch_id || (int) $recorded->cashier_user_id !== (int) $actor->getKey()
                    || $recorded->business_date !== $input['date'] || Money::decimal((string) $recorded->opening_amount) !== $opening) {
                    throw ValidationException::withMessages(['shift' => __('cash_shifts.changed_submission')]);
                }

                return $recorded->business_date;
            }

            $now = now(Cashbook::TIMEZONE);
            $date = $now->toDateString();
            if ($input['date'] !== $date) {
                throw ValidationException::withMessages(['shift' => __('cash_shifts.date_changed')]);
            }
            $shifts = self::query($workspace);
            if ((clone $shifts)->where('open_slot', 1)->exists()) {
                throw ValidationException::withMessages(['shift' => __('cash_shifts.already_open')]);
            }
            if ((clone $shifts)->where('finalized_day', $date)->exists()) {
                throw ValidationException::withMessages(['shift' => __('cash_shifts.day_locked')]);
            }

            $shift = DB::table('cash_shifts')->insertGetId([
                'tenant_id' => $workspace->tenant_id, 'branch_id' => $workspace->branch_id, 'cashier_user_id' => $actor->getKey(),
                'business_date' => $date, 'opened_at' => $now->utc(), 'opening_amount' => $opening,
                'state' => 'open', 'open_slot' => 1, 'opening_key' => $input['idempotency_key'],
            ]);
            AuditLog::append('cash_shift.opened', 'cash_shift', $shift, $workspace->tenant_id, $actor->getKey(), [
                'branch_id' => $workspace->branch_id, 'business_date' => $date,
            ]);

            return $date;
        }, 3);
    }

    public static function close(object $workspace, User $actor, int $id, string $counted, string $reviewed): string
    {
        return DB::transaction(function () use ($workspace, $actor, $id, $counted, $reviewed): string {
            SalesInvoices::lockWorkspace($workspace, $actor);
            $query = self::query($workspace)->where('cash_shifts.id', $id);
            $shift = (clone $query)->lockForUpdate()->firstOrFail();
            abort_unless(self::canClose($actor, $shift), 403);
            $counted = Money::decimal($counted);
            if ($shift->state === 'closed') {
                if (Money::decimal((string) $shift->counted_amount) !== $counted) {
                    throw ValidationException::withMessages(['shift' => __('cash_shifts.already_closed')]);
                }

                return $shift->business_date;
            }

            $totals = self::liveTotals($workspace, $shift);
            if ($reviewed !== $totals['expected']) {
                throw ValidationException::withMessages(['shift' => __('cash_shifts.amount_changed')]);
            }
            foreach (['expected', 'received', 'spent'] as $name) {
                if (BigDecimal::of($totals[$name])->abs()->isGreaterThan('9999999999999999999999.99')) {
                    throw ValidationException::withMessages(['shift' => __('cash_shifts.total_limit')]);
                }
            }
            $query->update([
                'closed_at' => now(), 'state' => 'closed', 'open_slot' => null, 'counted_amount' => $counted,
                'received_amount' => $totals['received'], 'spent_amount' => $totals['spent'], 'expected_amount' => $totals['expected'],
            ]);
            AuditLog::append('cash_shift.closed', 'cash_shift', $id, $workspace->tenant_id, $actor->getKey(), [
                'branch_id' => $workspace->branch_id, 'business_date' => $shift->business_date,
            ]);

            return $shift->business_date;
        }, 3);
    }

    public static function finalize(object $workspace, User $actor, int $id): string
    {
        return DB::transaction(function () use ($workspace, $actor, $id): string {
            SalesInvoices::lockWorkspace($workspace, $actor);
            abort_unless(ShopExpenses::canManage($actor, $workspace->tenant_id), 403);

            $query = self::query($workspace)->where('cash_shifts.id', $id);
            $shift = (clone $query)->lockForUpdate()->firstOrFail();
            if ($shift->finalized_at !== null) {
                return $shift->business_date;
            }
            $day = self::query($workspace)->where('business_date', $shift->business_date);
            $latest = (clone $day)->orderByDesc('id')->value('id');
            if ($shift->state !== 'closed' || (int) $latest !== $id || $day->where('open_slot', 1)->exists()) {
                throw ValidationException::withMessages(['shift' => __('cash_shifts.close_latest_first')]);
            }

            $query->update(['finalized_day' => $shift->business_date, 'finalized_at' => now()]);
            AuditLog::append('cash_day.finalized', 'cash_shift', $id, $workspace->tenant_id, $actor->getKey(), [
                'branch_id' => $workspace->branch_id, 'business_date' => $shift->business_date,
            ]);

            return $shift->business_date;
        }, 3);
    }

    /**
     * The shift that a cash entry of this moment belongs to, if any. A finalized day seals itself and every day before
     * it, because an entry dated earlier would change the totals that day was closed with.
     */
    public static function forCashPosting(object $workspace, CarbonInterface $effectiveAt, string $errorField): ?int
    {
        $date = $effectiveAt->copy()->setTimezone(Cashbook::TIMEZONE)->toDateString();
        $shifts = self::query($workspace);
        if ((clone $shifts)->where('finalized_day', '>=', $date)->exists()) {
            throw ValidationException::withMessages([$errorField => __('cash_shifts.day_locked')]);
        }
        $active = (clone $shifts)->where('open_slot', 1)->first(['id', 'business_date']);
        if ($active?->business_date === $date) {
            return (int) $active->id;
        }
        $isToday = $date === Cashbook::today();
        if ($active !== null && $isToday) {
            throw ValidationException::withMessages([$errorField => __('cash_shifts.previous_open')]);
        }
        if ($shifts->where('business_date', $date)->exists()) {
            throw ValidationException::withMessages([$errorField => __($isToday ? 'cash_shifts.open_needed' : 'cash_shifts.past_shift_closed')]);
        }

        return null;
    }

    /** @return array{opening: string, received: string, spent: string, expected: string} */
    public static function liveTotals(object $workspace, object $shift): array
    {
        $opening = Money::decimal((string) $shift->opening_amount);
        $movements = Cashbook::shiftMovements($workspace, $shift->id);
        $expected = BigDecimal::of($opening)->plus($movements['received'])->minus($movements['spent']);

        return ['opening' => $opening, ...$movements, 'expected' => (string) $expected];
    }
}
