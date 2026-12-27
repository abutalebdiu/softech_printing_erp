<?php

namespace App;

use Carbon\CarbonInterface;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class SalesLedger
{
    public const CASH = '1000';

    private const DIGITAL_RECEIPTS = '1010';

    private const RECEIVABLES = '1100';

    private const OWNER_FUNDS = '3000';

    private const SERVICE_REVENUE = '4000';

    public static function lines(object $workspace): Builder
    {
        return DB::table('journal_entries')->join('journal_lines', function (JoinClause $join): void {
            $join->on('journal_lines.tenant_id', '=', 'journal_entries.tenant_id')->on('journal_lines.journal_entry_id', '=', 'journal_entries.id');
        })->join('accounts', function (JoinClause $join): void {
            $join->on('accounts.tenant_id', '=', 'journal_lines.tenant_id')->on('accounts.id', '=', 'journal_lines.account_id');
        })->where('journal_entries.tenant_id', $workspace->tenant_id)->where('journal_entries.branch_id', $workspace->branch_id);
    }

    public static function recordInvoice(object $invoice, string $amount): void
    {
        self::post($invoice, [
            'entry_no' => 'JE-'.$invoice->invoice_no, 'source_type' => 'invoice', 'source_ref' => (string) $invoice->id,
            'posted_at' => $invoice->issued_at, 'idempotency_key' => 'invoice:'.$invoice->id,
        ], self::RECEIVABLES, self::SERVICE_REVENUE, $amount, 'invoice');
    }

    public static function recordReceipt(object $invoice, object $receipt): void
    {
        self::post($invoice, [
            'entry_no' => 'JE-RCT-'.$receipt->id, 'source_type' => 'payment', 'source_ref' => (string) $receipt->id,
            'posted_at' => $receipt->paid_at, 'idempotency_key' => 'payment:'.$receipt->id,
        ], $receipt->method === 'cash' ? self::CASH : self::DIGITAL_RECEIPTS, self::RECEIVABLES, $receipt->amount, 'payment');
    }

    public static function recordRefund(object $invoice, object $refund): void
    {
        $original = DB::table('journal_entries')->where('tenant_id', $invoice->tenant_id)->where('branch_id', $invoice->branch_id)
            ->where('idempotency_key', 'payment:'.$refund->reversal_of_id)->value('id');
        if ($original === null) {
            throw ValidationException::withMessages(['refund' => __('invoice_payments.refund_unavailable')]);
        }

        self::post($invoice, [
            'entry_no' => 'JE-RFD-'.$refund->id, 'source_type' => 'refund', 'source_ref' => (string) $refund->id,
            'posted_at' => $refund->paid_at, 'idempotency_key' => 'refund:'.$refund->id, 'reversal_of_id' => $original,
        ], self::RECEIVABLES, $refund->method === 'cash' ? self::CASH : self::DIGITAL_RECEIPTS, $refund->amount, 'refund');
    }

    public static function expenseAccount(int $tenant, string $code): int
    {
        return self::postingAccounts($tenant, [$code], 'expense')[$code];
    }

    public static function recordExpense(object $expense, string $code, CarbonInterface $effectiveAt): int
    {
        return self::post($expense, [
            'entry_no' => 'JE-EXP-'.$expense->id, 'source_type' => 'expense', 'source_ref' => (string) $expense->id,
            'posted_at' => $effectiveAt, 'idempotency_key' => 'expense:'.$expense->id,
        ], $code, match ($expense->method) {
            'cash' => self::CASH,
            ShopExpenses::OWNER_MONEY => self::OWNER_FUNDS,
            default => self::DIGITAL_RECEIPTS,
        }, $expense->amount, 'expense');
    }

    /**
     * Cancels an entry with a new one that swaps every debit and credit and points back to it. Nothing is edited. The new
     * entry is dated when the correction is made, so a day that was already counted stays as it was.
     *
     * @param  string  $original  the idempotency key of the entry to cancel
     * @param  array{entry_no: string, source_type: string, source_ref: string, posted_at: CarbonInterface, idempotency_key: string}  $entry
     */
    public static function reverse(object $scope, string $original, array $entry, string $errorField): void
    {
        $tenant = (int) $scope->tenant_id;
        $source = DB::table('journal_entries')->where('tenant_id', $tenant)->where('branch_id', $scope->branch_id)
            ->where('idempotency_key', $original)->value('id');
        if ($source === null) {
            throw ValidationException::withMessages([$errorField => __('sales_invoices.account_unavailable')]);
        }
        $lines = DB::table('journal_lines')->join('accounts', function (JoinClause $join): void {
            $join->on('accounts.tenant_id', '=', 'journal_lines.tenant_id')->on('accounts.id', '=', 'journal_lines.account_id');
        })->where('journal_lines.tenant_id', $tenant)->where('journal_lines.journal_entry_id', $source)->orderBy('journal_lines.id')
            ->get(['journal_lines.account_id', 'journal_lines.customer_id', 'journal_lines.debit', 'journal_lines.credit', 'accounts.code']);
        $shift = $lines->contains(fn (object $line): bool => (string) $line->code === self::CASH)
            ? CashShifts::forCashPosting($scope, $entry['posted_at'], $errorField) : null;
        $id = DB::table('journal_entries')->insertGetId(['tenant_id' => $tenant, 'branch_id' => $scope->branch_id, 'cash_shift_id' => $shift,
            'reversal_of_id' => $source, ...$entry]);
        DB::table('journal_lines')->insert($lines->map(fn (object $line): array => [
            'tenant_id' => $tenant, 'journal_entry_id' => $id, 'account_id' => $line->account_id, 'customer_id' => $line->customer_id,
            'debit' => Money::decimal((string) $line->credit), 'credit' => Money::decimal((string) $line->debit),
        ])->all());
    }

    /** @param array{entry_no: string, source_type: string, source_ref: string, posted_at: CarbonInterface, idempotency_key: string, reversal_of_id?: int} $entry */
    private static function post(object $scope, array $entry, string $debit, string $credit, string $amount, string $errorField): int
    {
        $tenant = (int) $scope->tenant_id;
        $shift = $debit === self::CASH || $credit === self::CASH ? CashShifts::forCashPosting($scope, $entry['posted_at'], $errorField) : null;
        $entryId = DB::table('journal_entries')->insertGetId(['tenant_id' => $tenant, 'branch_id' => $scope->branch_id, 'cash_shift_id' => $shift, ...$entry]);
        $accounts = self::postingAccounts($tenant, [$debit, $credit], $errorField);
        $line = ['tenant_id' => $tenant, 'journal_entry_id' => $entryId, 'customer_id' => $scope->customer_id ?? null];
        DB::table('journal_lines')->insert([
            [...$line, 'account_id' => $accounts[$debit], 'debit' => $amount, 'credit' => '0.00'],
            [...$line, 'account_id' => $accounts[$credit], 'debit' => '0.00', 'credit' => $amount],
        ]);

        return $entryId;
    }

    /** @param list<string> $codes @return array<int, int> */
    private static function postingAccounts(int $tenant, array $codes, string $errorField): array
    {
        $defaults = ShopExpenses::ACCOUNTS + [
            self::CASH => ['name_bn' => 'নগদ টাকা', 'name_en' => 'Cash', 'account_type' => 'asset'],
            self::DIGITAL_RECEIPTS => ['name_bn' => 'ডিজিটাল জমা', 'name_en' => 'Digital receipts', 'account_type' => 'asset'],
            self::RECEIVABLES => ['name_bn' => 'গ্রাহকের কাছে পাওনা', 'name_en' => 'Accounts receivable', 'account_type' => 'asset'],
            self::SERVICE_REVENUE => ['name_bn' => 'সার্ভিস বিক্রি', 'name_en' => 'Service revenue', 'account_type' => 'income'],
            self::OWNER_FUNDS => ['name_bn' => 'মালিকের দেওয়া টাকা', 'name_en' => "Owner's money", 'account_type' => 'equity'],
        ];
        $accounts = DB::table('accounts')->where('tenant_id', $tenant)->whereIn('code', $codes)
            ->orderBy('code')->lockForUpdate()->get()->keyBy('code');
        $ids = [];
        foreach ($codes as $code) {
            $fields = $defaults[$code];
            $account = $accounts->get($code);
            if ($account !== null && (! $account->active || $account->account_type !== $fields['account_type'])) {
                $message = $errorField === 'expense' ? 'shop_expenses.account_unavailable' : 'sales_invoices.account_unavailable';
                throw ValidationException::withMessages([$errorField => __($message)]);
            }
            $ids[$code] = $account->id ?? DB::table('accounts')->insertGetId(['tenant_id' => $tenant, 'code' => $code, ...$fields]);
        }

        return $ids;
    }
}
