<?php

namespace App;

use App\Http\Middleware\EnsurePlatformSecondFactor;
use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * FR-01-11: discount codes that the platform team gives out for subscription payments.
 *
 * A coupon takes a share (percent) or a fixed amount off the price of a plan. It can never make a
 * payment free, because every payment is checked by a person against a real receipt. A use is counted
 * from the moment a shop sends a payment with the coupon until that payment is rejected, so a coupon with
 * a limit cannot be over-used by payments that are still waiting. Once a payment is approved the use is
 * written to usage_logs. A shop can use a coupon once.
 */
final class Coupons
{
    public const SCOPE = 'platform';

    public const LIMIT = 200;

    public const TYPES = ['percent', 'fixed'];

    /** The largest share a percent coupon can take off, in hundredths of a percent (90.00 %). */
    public const MAX_PERCENT = 9000;

    public const CODE_PATTERN = '/\A[A-Z0-9][A-Z0-9-]{2,39}\z/';

    /** Days are chosen on the form in Bangladesh time: a coupon starts at 00:00 and ends at 23:59:59 of its days. */
    public const TIMEZONE = 'Asia/Dhaka';

    public static function platform(): Builder
    {
        return DB::table('coupons')->where('scope_key', self::SCOPE);
    }

    public static function normalize(mixed $code): ?string
    {
        if (! is_string($code)) {
            return null;
        }
        $code = Str::upper(Money::normalizeInput($code));

        return $code === '' ? null : $code;
    }

    /**
     * Payments that are waiting or approved hold a use of the coupon. Rejected ones release it. A caller that is about
     * to take a use passes $lock: a plain read inside its transaction would not see what was committed while it waited
     * for the coupon row, on MySQL and MariaDB.
     */
    private static function uses(int $couponId, ?int $tenantId = null, bool $lock = false): int
    {
        return DB::table('subscription_payments')->where('coupon_id', $couponId)->whereIn('state', ['pending', 'paid'])
            ->when($tenantId !== null, fn (Builder $query) => $query->where('tenant_id', $tenantId))
            ->when($lock, fn (Builder $query) => $query->lockForUpdate())->count();
    }

    /**
     * How many payments hold each coupon, for a page of coupons in one query.
     *
     * @param  list<int>  $couponIds
     * @return array<int, array{pending: int, paid: int}>
     */
    public static function useCounts(array $couponIds): array
    {
        $counts = array_fill_keys($couponIds, ['pending' => 0, 'paid' => 0]);
        $rows = DB::table('subscription_payments')->whereIn('coupon_id', $couponIds)->whereIn('state', ['pending', 'paid'])
            ->groupBy('coupon_id', 'state')->selectRaw('coupon_id, state, count(*) as total')->get();
        foreach ($rows as $row) {
            $counts[$row->coupon_id][$row->state] = (int) $row->total;
        }

        return $counts;
    }

    /**
     * The coupon behind a code, if this shop may use it now. With $lock the coupon row is held until the
     * transaction ends, so two payments cannot take the last use at the same time.
     */
    public static function inspect(string $code, int $tenantId, bool $lock = false): object
    {
        $query = self::platform()->where('code', $code);
        $coupon = ($lock ? $query->lockForUpdate() : $query)->first();
        $now = now()->toDateTimeString();

        $reason = match (true) {
            $coupon === null || ! $coupon->active => 'not_valid',
            $coupon->starts_at > $now => 'not_started',
            $coupon->ends_at < $now => 'expired',
            self::uses($coupon->id, $tenantId, $lock) > 0 => 'already_used',
            $coupon->max_uses !== null && self::uses($coupon->id, lock: $lock) >= $coupon->max_uses => 'used_up',
            default => null,
        };
        if ($reason !== null) {
            throw ValidationException::withMessages(['coupon_code' => __('coupons.'.$reason)]);
        }

        return $coupon;
    }

    /**
     * What the coupon takes off a price, or null when it cannot be used on it: a coupon never leaves nothing to pay.
     *
     * @return array{discount: string, payable: string}|null
     */
    public static function apply(object $coupon, string $price): ?array
    {
        $list = Money::minor($price);
        $value = Money::minor((string) $coupon->value);
        $discount = $coupon->discount_type === 'percent'
            ? intdiv($list, 10000) * $value + intdiv(($list % 10000) * $value, 10000)
            : $value;
        if ($discount < 1 || $discount >= $list) {
            return null;
        }

        return ['discount' => Money::fromMinor($discount), 'payable' => Money::fromMinor($list - $discount)];
    }

    /** @return array{coupon: object, discount: string, payable: string} */
    public static function quote(string $code, int $tenantId, string $price, bool $lock = false): array
    {
        $coupon = self::inspect($code, $tenantId, $lock);
        $result = self::apply($coupon, $price);
        if ($result === null) {
            throw ValidationException::withMessages(['coupon_code' => __('coupons.not_applicable')]);
        }

        return ['coupon' => $coupon] + $result;
    }

    /** The day, in Bangladesh time, that a stored moment falls on. */
    public static function day(string $moment): string
    {
        return Carbon::parse($moment, 'UTC')->setTimezone(self::TIMEZONE)->format('Y-m-d');
    }

    public static function today(): string
    {
        return now(self::TIMEZONE)->format('Y-m-d');
    }

    private static function startOf(string $day): string
    {
        return Carbon::createFromFormat('Y-m-d', $day, self::TIMEZONE)->setTime(0, 0)->utc()->toDateTimeString();
    }

    private static function endOf(string $day): string
    {
        return Carbon::createFromFormat('Y-m-d', $day, self::TIMEZONE)->setTime(23, 59, 59)->utc()->toDateTimeString();
    }

    /**
     * Creates a coupon, or changes the three things of an existing one that may change: when it ends, how
     * many times it can be used, and whether it is on. Its code, discount and start never change, so what
     * a shop was promised stays true.
     *
     * @param  array<string, mixed>  $input
     */
    public static function save(Request $request, ?int $id, array $input): int
    {
        try {
            return DB::transaction(function () use ($request, $id, $input): int {
                $actor = User::query()->lockForUpdate()->findOrFail($request->user()->getKey());
                abort_unless($actor->status === 'active' && $actor->hasVerifiedEmail() && $actor->canManagePlans()
                    && EnsurePlatformSecondFactor::confirmedFor($actor, $request->session()), 403);

                $now = now();
                $maxUses = $input['max_uses'] ?? null;
                $maxUses = $maxUses === null || $maxUses === '' ? null : (int) $input['max_uses'];

                if ($id === null) {
                    if (self::platform()->count() >= self::LIMIT) {
                        throw ValidationException::withMessages(['code' => __('coupons.limit', ['count' => self::LIMIT])]);
                    }
                    if (self::platform()->where('code', $input['code'])->exists()) {
                        throw ValidationException::withMessages(['code' => __('coupons.duplicate')]);
                    }
                    $values = [
                        'code' => $input['code'], 'discount_type' => $input['discount_type'], 'value' => Money::decimal($input['value']),
                        'max_uses' => $maxUses, 'starts_at' => self::startOf($input['starts_on']), 'ends_at' => self::endOf($input['ends_on']), 'active' => (bool) $input['active'],
                    ];
                    $id = self::platform()->insertGetId([
                        ...$values, 'tenant_id' => null, 'scope_key' => self::SCOPE, 'created_at' => $now, 'updated_at' => $now,
                    ]);
                    AuditLog::append('coupon.created', 'coupon', $id, null, $actor->getKey(), $values);

                    return $id;
                }

                $coupon = self::platform()->where('id', $id)->lockForUpdate()->first();
                abort_if($coupon === null, 404);
                $endsAt = self::endOf($input['ends_on']);
                if ($endsAt < $coupon->starts_at) {
                    throw ValidationException::withMessages(['ends_on' => __('coupons.ends_before_start')]);
                }
                $uses = self::uses($id);
                if ($maxUses !== null && $maxUses < $uses) {
                    throw ValidationException::withMessages(['max_uses' => __('coupons.max_below_uses', ['count' => $uses])]);
                }
                $changes = [];
                if ($maxUses !== ($coupon->max_uses === null ? null : (int) $coupon->max_uses)) {
                    $changes['max_uses'] = $maxUses;
                }
                if ($endsAt !== $coupon->ends_at) {
                    $changes['ends_at'] = $endsAt;
                }
                if ((bool) $input['active'] !== (bool) $coupon->active) {
                    $changes['active'] = (bool) $input['active'];
                }
                if ($changes === []) {
                    return $id;
                }
                self::platform()->where('id', $id)->update([...$changes, 'updated_at' => $now]);
                AuditLog::append('coupon.updated', 'coupon', $id, null, $actor->getKey(), ['code' => $coupon->code, ...$changes]);

                return $id;
            }, 3);
        } catch (UniqueConstraintViolationException $exception) {
            if ($id === null && self::platform()->where('code', $input['code'])->exists()) {
                throw ValidationException::withMessages(['code' => __('coupons.duplicate')]);
            }

            throw $exception;
        }
    }
}
