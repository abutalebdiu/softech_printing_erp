<?php

namespace App\Http\Controllers;

use App\Cashbook;
use App\CashShifts;
use App\Money;
use App\ShopExpenses;
use Brick\Math\BigDecimal;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class CashShiftController extends Controller
{
    public function index(Request $request): Response|RedirectResponse
    {
        $workspace = $request->attributes->get('salesWorkspace');
        $today = Cashbook::today();

        return DB::transaction(function () use ($request, $workspace, $today): Response|RedirectResponse {
            $listing = CashShifts::query($workspace)->join('users', 'users.id', '=', 'cash_shifts.cashier_user_id')
                ->select(['cash_shifts.*', 'users.name as cashier']);
            $active = (clone $listing)->where('cash_shifts.open_slot', 1)->first();
            $date = $request->query('date', $active->business_date ?? $today);
            $validator = Validator::make(['date' => $date], ['date' => ['required', 'date_format:Y-m-d', 'after_or_equal:1000-01-01', 'before_or_equal:'.$today]]);
            if ($validator->fails()) {
                return to_route('cash-shifts.index')->withErrors($validator);
            }

            $shifts = $listing->where('cash_shifts.business_date', $date)->orderByDesc('cash_shifts.id');
            $latest = (clone $shifts)->first();
            $history = $shifts->where('cash_shifts.state', 'closed')->simplePaginate(15)->appends(['date' => $date])
                ->through(fn (object $shift): array => $this->closedShift($shift));
            $canOpen = $date === $today && $active === null && $latest?->finalized_at === null;
            $canFinalize = $latest?->state === 'closed' && $latest->finalized_at === null
                && ShopExpenses::canManage($request->user(), $workspace->tenant_id);

            return Inertia::render('CashShifts', [
                'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en, 'branch_bn' => $workspace->branch_bn, 'branch_en' => $workspace->branch_en],
                'date' => $date, 'today' => $today, 'branchId' => (int) $workspace->branch_id,
                'submission' => $canOpen ? Str::uuid()->toString() : null,
                'active' => $active?->business_date === $date ? [
                    'id' => (int) $active->id, 'cashier' => $active->cashier, 'openedAt' => $this->timestamp($active->opened_at),
                    'totals' => CashShifts::liveTotals($workspace, $active),
                    'closeUrl' => CashShifts::canClose($request->user(), $active) ? route('cash-shifts.close', $active->id) : null,
                ] : null,
                'otherActiveUrl' => $active !== null && $active->business_date !== $date ? $this->dayUrl($active->business_date) : null,
                'history' => $history, 'dayTotals' => Cashbook::dailyMovements($workspace, $date),
                'finalizedAt' => $latest === null ? null : $this->timestamp($latest->finalized_at),
                'indexUrl' => route('cash-shifts.index'), 'cashbookUrl' => route('cashbook.index', ['date' => $date]),
                'openUrl' => $canOpen ? route('cash-shifts.open') : null,
                'finalizeUrl' => $canFinalize ? route('cash-shifts.finalize', $latest->id) : null,
            ]);
        });
    }

    public function open(Request $request): RedirectResponse
    {
        try {
            $this->normalizeAmount($request);
            $input = $request->validate([
                'branch_id' => ['required', 'integer', 'min:1'], 'date' => ['required', 'date_format:Y-m-d'],
                'idempotency_key' => ['required', 'uuid'], 'amount' => ['required', 'string', Money::INPUT_RULE],
            ], [], ['amount' => __('cash_shifts.opening_amount')]);
            $input['idempotency_key'] = Str::lower($input['idempotency_key']);
            $date = CashShifts::open($request->attributes->get('salesWorkspace'), $request->user(), $input);
        } catch (ValidationException $error) {
            return to_route('cash-shifts.index')->withErrors($error->errors());
        }

        return redirect($this->dayUrl($date))->with('status', __('cash_shifts.opened'));
    }

    public function close(Request $request, int $shift): RedirectResponse
    {
        $workspace = $request->attributes->get('salesWorkspace');
        $record = CashShifts::query($workspace)->where('cash_shifts.id', $shift)->firstOrFail();
        abort_unless(CashShifts::canClose($request->user(), $record), 403);
        try {
            $this->normalizeAmount($request);
            $input = $request->validate(['amount' => ['required', 'string', Money::INPUT_RULE],
                'expected' => ['required', 'string', 'regex:/\A-?[0-9]{1,22}\.[0-9]{2}\z/']], [], ['amount' => __('cash_shifts.counted_amount')]);
            $date = CashShifts::close($workspace, $request->user(), $shift, $input['amount'], $input['expected']);
        } catch (ValidationException $error) {
            return redirect($this->dayUrl($record->business_date))->withErrors($error->errors());
        }

        return redirect($this->dayUrl($date))->with('status', __('cash_shifts.closed'));
    }

    public function finalize(Request $request, int $shift): RedirectResponse
    {
        $workspace = $request->attributes->get('salesWorkspace');
        abort_unless(ShopExpenses::canManage($request->user(), $workspace->tenant_id), 403);
        $record = CashShifts::query($workspace)->where('cash_shifts.id', $shift)->firstOrFail(['business_date']);
        try {
            $date = CashShifts::finalize($workspace, $request->user(), $shift);
        } catch (ValidationException $error) {
            return redirect($this->dayUrl($record->business_date))->withErrors($error->errors());
        }

        return redirect($this->dayUrl($date))->with('status', __('cash_shifts.day_finalized'));
    }

    private function closedShift(object $shift): array
    {
        return [
            'id' => (int) $shift->id, 'cashier' => $shift->cashier, 'openedAt' => $this->timestamp($shift->opened_at),
            'closedAt' => $this->timestamp($shift->closed_at), 'counted' => Money::decimal((string) $shift->counted_amount),
            'difference' => (string) BigDecimal::of((string) $shift->counted_amount)->minus((string) $shift->expected_amount)->toScale(2),
            'totals' => [
                'opening' => Money::decimal((string) $shift->opening_amount), 'received' => Money::decimal((string) $shift->received_amount),
                'spent' => Money::decimal((string) $shift->spent_amount), 'expected' => (string) BigDecimal::of((string) $shift->expected_amount)->toScale(2),
            ],
        ];
    }

    private function normalizeAmount(Request $request): void
    {
        $amount = $request->input('amount');
        if (is_string($amount)) {
            $request->merge(['amount' => str_replace(mb_str_split('০১২৩৪৫৬৭৮৯'), str_split('0123456789'), trim($amount))]);
        }
    }

    private function dayUrl(string $date): string
    {
        return route('cash-shifts.index', ['date' => $date]);
    }

    private function timestamp(?string $value): ?string
    {
        return $value === null ? null : Carbon::parse($value, 'UTC')->toIso8601String();
    }
}
