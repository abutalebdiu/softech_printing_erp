<?php

namespace App;

use Brick\Math\BigDecimal;
use Carbon\CarbonImmutable;
use Generator;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator as ValidatorFactory;
use Illuminate\Validation\Validator;

final class IncomeExpenseReport
{
    /** The rules for a report period, shared by the page and its download. */
    public static function periodValidator(mixed $from, mixed $to): Validator
    {
        $rules = ['bail', 'required', 'date_format:Y-m-d', 'before_or_equal:'.Cashbook::today()];

        return ValidatorFactory::make(['from' => $from, 'to' => $to], ['from' => [...$rules, 'after_or_equal:1000-01-01'], 'to' => [...$rules, 'after_or_equal:from']], [
            'to.after_or_equal' => __('income_expense.date_order'),
        ], __('income_expense.fields'));
    }

    /**
     * @return array{
     *     totals: array{income: string, expense: string, net: string},
     *     accounts: array<string, list<array{code: string, name_bn: string, name_en: ?string, amount: string}>>,
     *     purchases: string
     * }
     */
    public static function forPeriod(object $workspace, string $from, string $to): array
    {
        $start = CarbonImmutable::parse($from, Cashbook::TIMEZONE)->utc()->toDateTimeString();
        $end = CarbonImmutable::parse($to, Cashbook::TIMEZONE)->addDay()->utc()->toDateTimeString();
        $lines = SalesLedger::lines($workspace)->where('journal_entries.posted_at', '>=', $start)
            ->where('journal_entries.posted_at', '<', $end)->whereIn('accounts.account_type', ['income', 'expense']);

        $zero = BigDecimal::zero()->toScale(2);
        $totals = ['income' => $zero, 'expense' => $zero];
        $accounts = ['income' => [], 'expense' => []];
        foreach (self::accountBalances($lines) as [$account, $netCredit]) {
            $type = $account->account_type;
            $amount = $type === 'income' ? $netCredit : $netCredit->negated();
            $accounts[$type][] = [
                'code' => $account->code, 'name_bn' => $account->name_bn, 'name_en' => $account->name_en, 'amount' => (string) $amount,
            ];
            $totals[$type] = $totals[$type]->plus($amount);
        }

        return [
            'totals' => ['income' => (string) $totals['income'], 'expense' => (string) $totals['expense'],
                'net' => (string) $totals['income']->minus($totals['expense'])],
            'accounts' => $accounts,
            'purchases' => self::purchases($workspace, $start, $end),
        ];
    }

    /**
     * The goods received in the period. Receiving them writes nothing to the ledger, so the report says so and shows the
     * amount beside its totals, never inside them.
     */
    private static function purchases(object $workspace, string $start, string $end): string
    {
        $minor = PurchaseInventory::receipts($workspace)->where('state', '!=', 'void')
            ->where('purchased_at', '>=', $start)->where('purchased_at', '<', $end)
            ->selectRaw('COALESCE(SUM('.InvoicePayments::minorUnits('total').'), 0) AS minor')->value('minor');

        return (string) BigDecimal::of((string) $minor)->withPointMovedLeft(2)->toScale(2);
    }

    /** @return Generator<int, array{object, BigDecimal}> */
    private static function accountBalances(Builder $lines): Generator
    {
        $columns = ['accounts.code', 'accounts.account_type', 'accounts.name_bn', 'accounts.name_en'];
        $lines->select($columns)->orderBy('accounts.code');
        if (DB::connection()->getDriverName() !== 'sqlite') {
            $accounts = $lines->groupBy($columns)->selectRaw('SUM(journal_lines.credit - journal_lines.debit) as net_credit')->get();
            foreach ($accounts as $account) {
                yield [$account, BigDecimal::of((string) $account->net_credit)->toScale(2)];
            }

            return;
        }

        // SQLite may coerce decimal text to floats, so accumulate the original amounts.
        $accounts = $balances = [];
        $zero = BigDecimal::zero()->toScale(2);
        foreach ($lines->addSelect(['journal_lines.credit', 'journal_lines.debit'])->cursor() as $line) {
            $code = $line->code;
            $accounts[$code] ??= $line;
            $balances[$code] = ($balances[$code] ?? $zero)->plus((string) $line->credit)->minus((string) $line->debit);
        }
        foreach ($accounts as $code => $account) {
            yield [$account, $balances[$code]];
        }
    }
}
