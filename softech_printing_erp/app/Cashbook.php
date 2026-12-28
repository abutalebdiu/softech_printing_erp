<?php

namespace App;

use Brick\Math\BigDecimal;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Pagination\Paginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator as ValidatorFactory;
use Illuminate\Validation\Validator;

final class Cashbook
{
    public const TIMEZONE = 'Asia/Dhaka';

    private const ENTRY_COLUMNS = ['journal_entries.entry_no', 'journal_entries.source_type', 'journal_entries.source_ref',
        'expenses.description', 'journal_lines.debit', 'journal_lines.credit'];

    public static function today(): string
    {
        return now(self::TIMEZONE)->toDateString();
    }

    /** The rules for the day of a cashbook, shared by the page and its download. */
    public static function dateValidator(mixed $date): Validator
    {
        return ValidatorFactory::make(['date' => $date], ['date' => ['required', 'date_format:Y-m-d', 'after_or_equal:1000-01-01',
            'before_or_equal:'.self::today()]], [], __('shop_expenses.fields'));
    }

    /** @return array{totals: array{opening: string, received: string, spent: string, closing: string}, entries: Paginator} */
    public static function day(object $workspace, string $date): array
    {
        return self::readDay($workspace, $date, fn (Builder $entries): Paginator => $entries
            ->simplePaginate(25, self::ENTRY_COLUMNS)->appends(['date' => $date])->through(self::entry(...)));
    }

    /**
     * The same day with every entry on one list, for a download.
     *
     * @return array{totals: array{opening: string, received: string, spent: string, closing: string}, entries: list<array{number: string, description: ?string, direction: string, type: string, amount: string}>}
     */
    public static function wholeDay(object $workspace, string $date): array
    {
        return self::readDay($workspace, $date, fn (Builder $entries): array => $entries->get(self::ENTRY_COLUMNS)->map(self::entry(...))->all());
    }

    /** The day's totals and its entries, the newest first, read from one moment. */
    private static function readDay(object $workspace, string $date, Closure $take): array
    {
        $day = CarbonImmutable::parse($date, self::TIMEZONE)->startOfDay();
        $start = $day->utc()->toDateTimeString();
        $end = $day->addDay()->utc()->toDateTimeString();
        $cash = self::cash($workspace)->where('journal_entries.posted_at', '<', $end);

        return DB::transaction(function () use ($cash, $start, $take): array {
            $totals = self::totals(clone $cash, $start);
            $entries = $cash->where('journal_entries.posted_at', '>=', $start)->leftJoin('expenses', function (JoinClause $join): void {
                // A reversal points back to the expense's entry, so it shows the same description.
                $join->on('expenses.tenant_id', '=', 'journal_entries.tenant_id')->on('expenses.branch_id', '=', 'journal_entries.branch_id')
                    ->on('expenses.journal_entry_id', '=', DB::raw('COALESCE(journal_entries.reversal_of_id, journal_entries.id)'));
            })->orderByDesc('journal_entries.posted_at')->orderByDesc('journal_entries.id')->orderByDesc('journal_lines.id');

            return ['totals' => $totals, 'entries' => $take($entries)];
        });
    }

    /** @return array{number: string, description: ?string, direction: string, type: string, amount: string} */
    private static function entry(object $row): array
    {
        $isReceipt = BigDecimal::of((string) $row->debit)->isPositive();
        $number = match ($row->source_type) {
            'payment' => InvoicePayments::number((int) $row->source_ref),
            'refund' => InvoicePayments::number((int) $row->source_ref, 'refund'),
            'expense', 'expense_reversal' => ShopExpenses::number((int) $row->source_ref),
            default => $row->entry_no,
        };

        return ['number' => $number, 'description' => $row->description, 'direction' => $isReceipt ? 'in' : 'out', 'type' => $row->source_type,
            'amount' => Money::decimal((string) ($isReceipt ? $row->debit : $row->credit))];
    }

    /** @return array{received: string, spent: string} */
    public static function shiftMovements(object $workspace, int $shift): array
    {
        $totals = self::totals(self::cash($workspace)->where('journal_entries.cash_shift_id', $shift), null);

        return ['received' => $totals['received'], 'spent' => $totals['spent']];
    }

    /** @return array{received: string, spent: string} */
    public static function dailyMovements(object $workspace, string $date): array
    {
        $day = CarbonImmutable::parse($date, self::TIMEZONE)->startOfDay();
        $totals = self::totals(self::cash($workspace)->where('journal_entries.posted_at', '>=', $day->utc()->toDateTimeString())
            ->where('journal_entries.posted_at', '<', $day->addDay()->utc()->toDateTimeString()), null);

        return ['received' => $totals['received'], 'spent' => $totals['spent']];
    }

    private static function cash(object $workspace): Builder
    {
        return SalesLedger::lines($workspace)->where('accounts.code', SalesLedger::CASH);
    }

    /** @return array{opening: string, received: string, spent: string, closing: string} */
    private static function totals(Builder $cash, ?string $start): array
    {
        if (DB::connection()->getDriverName() === 'sqlite') {
            // SQLite's numeric SUM can coerce stored decimal text to floating point.
            $opening = $received = $spent = BigDecimal::zero()->toScale(2);
            foreach ($cash->select(['journal_entries.posted_at', 'journal_lines.debit', 'journal_lines.credit'])->cursor() as $line) {
                if ($start !== null && $line->posted_at < $start) {
                    $opening = $opening->plus((string) $line->debit)->minus((string) $line->credit);
                } else {
                    $received = $received->plus((string) $line->debit);
                    $spent = $spent->plus((string) $line->credit);
                }
            }
        } elseif ($start === null) {
            $sums = $cash->selectRaw('COALESCE(SUM(debit), 0) AS received, COALESCE(SUM(credit), 0) AS spent')->first();
            $opening = BigDecimal::zero()->toScale(2);
            $received = BigDecimal::of((string) $sums->received)->toScale(2);
            $spent = BigDecimal::of((string) $sums->spent)->toScale(2);
        } else {
            $sums = $cash->selectRaw('COALESCE(SUM(CASE WHEN journal_entries.posted_at < ? THEN debit - credit ELSE 0 END), 0) AS opening,
                COALESCE(SUM(CASE WHEN journal_entries.posted_at >= ? THEN debit ELSE 0 END), 0) AS received,
                COALESCE(SUM(CASE WHEN journal_entries.posted_at >= ? THEN credit ELSE 0 END), 0) AS spent', [$start, $start, $start])->first();
            $opening = BigDecimal::of((string) $sums->opening)->toScale(2);
            $received = BigDecimal::of((string) $sums->received)->toScale(2);
            $spent = BigDecimal::of((string) $sums->spent)->toScale(2);
        }

        return ['opening' => (string) $opening, 'received' => (string) $received, 'spent' => (string) $spent,
            'closing' => (string) $opening->plus($received)->minus($spent)];
    }
}
