<?php

namespace App;

use App\Models\User;
use Brick\Math\BigDecimal;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class ShopExpenses
{
    public const ACCOUNTS = [
        '5100' => ['name_bn' => 'দোকানের উপকরণ', 'name_en' => 'Supplies', 'account_type' => 'expense'],
        '5200' => ['name_bn' => 'দোকান ভাড়া', 'name_en' => 'Rent', 'account_type' => 'expense'],
        '5300' => ['name_bn' => 'বিদ্যুৎ ও সেবা বিল', 'name_en' => 'Utilities', 'account_type' => 'expense'],
        '5400' => ['name_bn' => 'যাতায়াত ও পরিবহন', 'name_en' => 'Transport', 'account_type' => 'expense'],
        '5500' => ['name_bn' => 'মেরামত', 'name_en' => 'Repairs', 'account_type' => 'expense'],
        Payroll::ACCOUNT => ['name_bn' => 'কর্মীর বেতন ও অগ্রিম', 'name_en' => 'Salaries and advances', 'account_type' => 'expense'],
        '5900' => ['name_bn' => 'অন্যান্য খরচ', 'name_en' => 'Other expenses', 'account_type' => 'expense'],
    ];

    /**
     * The categories a person picks when writing an expense by hand. Salaries are written on the payroll page, which
     * keeps who was paid and for which month.
     *
     * @return array<int|string, array{name_bn: string, name_en: string, account_type: string}>
     */
    public static function categories(): array
    {
        return array_diff_key(self::ACCOUNTS, [Payroll::ACCOUNT => true]);
    }

    /** The owner paid from their own pocket: the shop's drawer and digital receipts are not touched. */
    public const OWNER_MONEY = 'owner';

    public const METHODS = [...InvoicePayments::METHODS, self::OWNER_MONEY];

    public static function canManage(User $user, int $tenant): bool
    {
        return TenantRoles::assignments($tenant, $user->getMorphClass())->where('model_has_roles.model_id', $user->getKey())
            ->whereIn('roles.name', [TenantRoles::OWNER, 'manager', 'accountant'])->exists();
    }

    public static function number(int $id): string
    {
        return 'EXP-'.str_pad((string) $id, 8, '0', STR_PAD_LEFT);
    }

    public static function listing(int $tenant): Builder
    {
        return DB::table('expenses')->join('accounts', function (JoinClause $join): void {
            $join->on('accounts.tenant_id', '=', 'expenses.tenant_id')->on('accounts.id', '=', 'expenses.account_id');
        })->where('expenses.tenant_id', $tenant)
            ->select(['expenses.*', 'accounts.code', 'accounts.name_bn', 'accounts.name_en']);
    }

    /**
     * Takes a wrong expense back with a reason. Asking again for an expense that is already reversed changes nothing.
     */
    public static function reverse(object $workspace, User $actor, int $id, string $reason): void
    {
        DB::transaction(function () use ($workspace, $actor, $id, $reason): void {
            SalesInvoices::lockWorkspace($workspace, $actor);
            $tenant = (int) $workspace->tenant_id;
            abort_unless(self::canManage($actor, $tenant), 403);
            $expense = DB::table('expenses')->where('tenant_id', $tenant)->where('branch_id', $workspace->branch_id)
                ->where('id', $id)->lockForUpdate()->firstOrFail();
            if ($expense->state === 'reversed') {
                return;
            }

            // A salary or an advance that this expense paid is cancelled with it.
            Payroll::expenseReversed($workspace, $actor, $id);

            $now = now();
            SalesLedger::reverse($expense, 'expense:'.$id, [
                'entry_no' => 'JE-REV-EXP-'.$id, 'source_type' => 'expense_reversal', 'source_ref' => (string) $id,
                'posted_at' => $now, 'idempotency_key' => 'expense_reversal:'.$id,
            ], 'reason');
            DB::table('expenses')->where('tenant_id', $tenant)->where('id', $id)->update([
                'state' => 'reversed', 'reversed_at' => $now, 'reversed_by' => $actor->getKey(), 'reversal_reason' => $reason,
            ]);
            AuditLog::append('expense.reversed', 'expense', $id, $tenant, $actor->getKey(), [
                'branch_id' => $workspace->branch_id, 'method' => $expense->method,
            ]);
        }, 3);
    }

    /** @param array{branch_id: int, idempotency_key: string, category: string, description: string, expense_date: string, amount: string, method: string, confirm_drawer?: bool} $input */
    public static function post(object $workspace, User $actor, array $input): int
    {
        if ((int) $input['branch_id'] !== (int) $workspace->branch_id) {
            throw ValidationException::withMessages(['branch_id' => __('shop_expenses.branch_changed')]);
        }
        $amount = Money::decimal($input['amount']);
        if ($amount === '0.00') {
            throw ValidationException::withMessages(['amount' => __('shop_expenses.positive_amount')]);
        }

        return DB::transaction(function () use ($workspace, $actor, $input, $amount): int {
            SalesInvoices::lockWorkspace($workspace, $actor);
            $tenant = (int) $workspace->tenant_id;
            abort_unless(self::canManage($actor, $tenant), 403);

            $recorded = self::listing($tenant)->where('expenses.idempotency_key', $input['idempotency_key'])->first();
            if ($recorded !== null) {
                if ((int) $recorded->branch_id !== (int) $workspace->branch_id || $recorded->code !== $input['category']
                    || $recorded->description !== $input['description'] || $recorded->method !== $input['method']
                    || $recorded->expense_date !== $input['expense_date'] || Money::decimal((string) $recorded->amount) !== $amount) {
                    throw ValidationException::withMessages(['expense' => __('shop_expenses.changed_submission')]);
                }

                return (int) $recorded->id;
            }
            if ($input['method'] === 'cash' && ! ($input['confirm_drawer'] ?? false)) {
                self::checkDrawer($workspace, $input['expense_date'], $amount);
            }

            $fields = [
                'tenant_id' => $tenant, 'branch_id' => $workspace->branch_id,
                'account_id' => SalesLedger::expenseAccount($tenant, $input['category']),
                'description' => $input['description'], 'amount' => $amount, 'expense_date' => $input['expense_date'],
                'method' => $input['method'], 'state' => 'posted', 'idempotency_key' => $input['idempotency_key'],
            ];
            $expense = DB::table('expenses')->insertGetId($fields);
            $time = now(Cashbook::TIMEZONE)->toTimeString();
            $effectiveAt = CarbonImmutable::parse($input['expense_date'].' '.$time, Cashbook::TIMEZONE)->utc();
            $entry = SalesLedger::recordExpense((object) ['id' => $expense, ...$fields], $input['category'], $effectiveAt);
            DB::table('expenses')->where('tenant_id', $tenant)->where('id', $expense)->update(['journal_entry_id' => $entry]);
            AuditLog::append('expense.posted', 'expense', $expense, $tenant, $actor->getKey(), [
                'branch_id' => $workspace->branch_id, 'expense_date' => $input['expense_date'], 'method' => $input['method'],
            ]);

            return $expense;
        }, 3);
    }

    /**
     * Stops a cash expense that is bigger than what the open shift's drawer should hold, until the person says it is
     * right. The error carries the amount the drawer should hold, for the page to show.
     */
    private static function checkDrawer(object $workspace, string $date, string $amount): void
    {
        $shift = CashShifts::query($workspace)->where('cash_shifts.open_slot', 1)->where('cash_shifts.business_date', $date)->first();
        if ($shift === null) {
            return;
        }
        $expected = CashShifts::liveTotals($workspace, $shift)['expected'];
        if (BigDecimal::of($amount)->isGreaterThan($expected)) {
            throw ValidationException::withMessages(['drawer' => $expected]);
        }
    }
}
