<?php

namespace App;

use Generator;

/**
 * The Excel downloads of the selected branch's reports. Each holds the figures its page or CSV file already shows, and no
 * others. Every method returns the bytes of an .xlsx file.
 */
final class ReportWorkbooks
{
    public static function invoices(object $workspace, bool $withPhones): string
    {
        $rows = function () use ($workspace, $withPhones): Generator {
            yield array_map(Xlsx::heading(...), SalesExports::headings('invoices'));
            foreach (SalesExports::invoiceRecords($workspace, $withPhones) as $bill) {
                yield [$bill['number'], Xlsx::date($bill['issuedAt']), $bill['customer'], $bill['phone'], Xlsx::amount($bill['total']),
                    Xlsx::amount($bill['received']), Xlsx::amount($bill['due']), $bill['state']];
            }
        };

        return self::file([['name' => __('sales_exports.sheets.invoices'), 'widths' => [16, 18, 30, 16, 16, 16, 16, 12], 'header' => true, 'rows' => $rows()]]);
    }

    public static function dues(object $workspace, bool $withPhones): string
    {
        $rows = function () use ($workspace, $withPhones): Generator {
            yield array_map(Xlsx::heading(...), SalesExports::headings('dues'));
            foreach (SalesExports::dueRecords($workspace, $withPhones) as $bill) {
                yield [$bill['customer'], $bill['phone'], $bill['number'], Xlsx::date($bill['issuedAt']), Xlsx::amount($bill['total']),
                    Xlsx::amount($bill['due'])];
            }
        };

        return self::file([['name' => __('sales_exports.sheets.dues'), 'widths' => [30, 16, 16, 18, 16, 16], 'header' => true, 'rows' => $rows()]]);
    }

    /** The sales report of a period: its totals, then by payment method, by day and by service. */
    public static function sales(object $workspace, string $from, string $to): string
    {
        $report = SalesReports::daily($workspace, $from, $to);
        $totals = $report['totals'];

        return self::file([
            self::summary($workspace, [
                [self::label('from'), Xlsx::date($from)],
                [self::label('to'), Xlsx::date($to)],
                [],
                [self::label('invoices'), Xlsx::number($totals['invoices'])],
                [self::label('sales'), Xlsx::amount($totals['sales'])],
                [self::label('voided_bills'), Xlsx::number($totals['voidedBills'])],
                [self::label('voided'), Xlsx::amount($totals['voided'])],
                [self::label('received'), Xlsx::amount($totals['received'])],
                [self::label('refunded'), Xlsx::amount($totals['refunded'])],
                [self::label('net_received'), Xlsx::amount($totals['net'])],
                [self::label('still_due'), Xlsx::amount($totals['stillDue'])],
            ]),
            self::table('methods', [28, 16, 16, 16], ['method', 'received', 'refunded', 'net_received'], array_map(
                fn (array $row): array => [__('sales_exports.method.'.$row['method']), Xlsx::amount($row['received']),
                    Xlsx::amount($row['refunded']), Xlsx::amount($row['net'])], $report['methods'],
            )),
            self::table('days', [14, 12, 16, 16, 16], ['date', 'invoices', 'sales', 'voided', 'net_received'], array_map(
                fn (array $row): array => [Xlsx::date($row['date']), Xlsx::number($row['invoices']), Xlsx::amount($row['sales']),
                    Xlsx::amount($row['voided']), Xlsx::amount($row['net'])], $report['days'],
            )),
            self::table('services', [36, 14, 16], ['service', 'quantity', 'sales'], array_map(
                fn (array $row): array => [self::name($row['name_bn'], $row['name_en']), Xlsx::number($row['quantity']),
                    Xlsx::amount($row['sales'])], $report['services'],
            )),
        ]);
    }

    public static function incomeExpense(object $workspace, string $from, string $to): string
    {
        $report = IncomeExpenseReport::forPeriod($workspace, $from, $to);
        $rows = [
            [self::label('from'), Xlsx::date($from)],
            [self::label('to'), Xlsx::date($to)],
            [],
            [self::label('income'), Xlsx::amount($report['totals']['income'])],
            [self::label('expense'), Xlsx::amount($report['totals']['expense'])],
            [self::label('income_net'), Xlsx::amount($report['totals']['net'])],
        ];
        // Goods received are never part of the expenses, so the row stands apart and says so.
        if ($report['purchases'] !== '0.00') {
            array_push($rows, [], [self::label('purchases'), Xlsx::amount($report['purchases'])]);
        }
        $sheets = [self::summary($workspace, $rows)];
        foreach (['income', 'expense'] as $type) {
            $sheets[] = self::table($type, [36, 18], ['account', 'amount'], array_map(
                fn (array $account): array => [self::name($account['name_bn'], $account['name_en']), Xlsx::amount($account['amount'])],
                $report['accounts'][$type],
            ));
        }

        return self::file($sheets);
    }

    /** One day of the cashbook: its totals and every cash entry, money going out as a minus amount, as the page shows it. */
    public static function cashbook(object $workspace, string $date): string
    {
        $day = Cashbook::wholeDay($workspace, $date);

        return self::file([
            self::summary($workspace, [
                [self::label('date'), Xlsx::date($date)],
                [],
                [self::label('opening'), Xlsx::amount($day['totals']['opening'])],
                [self::label('cash_received'), Xlsx::amount($day['totals']['received'])],
                [self::label('cash_spent'), Xlsx::amount($day['totals']['spent'])],
                [self::label('closing'), Xlsx::amount($day['totals']['closing'])],
            ]),
            self::table('entries', [18, 16, 40, 16], ['number', 'type', 'description', 'amount'], array_map(fn (array $entry): array => [
                $entry['number'],
                __('sales_exports.cash_type.'.match (true) {
                    $entry['type'] === 'refund' => 'refund',
                    $entry['type'] === 'expense_reversal' => 'reversal',
                    $entry['direction'] === 'in' => 'receipt',
                    default => 'expense',
                }),
                $entry['description'],
                Xlsx::amount(($entry['direction'] === 'out' ? '-' : '').$entry['amount']),
            ], $day['entries'])),
        ]);
    }

    /** @param list<array{name: string, widths: list<int>, rows: iterable<list<mixed>>, header?: bool}> $sheets */
    private static function file(array $sheets): string
    {
        return Xlsx::workbook($sheets, app()->getLocale() === 'bn' ? 'Nirmala UI' : 'Calibri');
    }

    /**
     * The first sheet of a report: whose it is, then the given rows.
     *
     * @param  list<list<mixed>>  $rows
     * @return array{name: string, widths: list<int>, rows: list<list<mixed>>}
     */
    private static function summary(object $workspace, array $rows): array
    {
        return ['name' => __('sales_exports.sheets.summary'), 'widths' => [40, 22], 'rows' => [
            [self::label('shop'), self::name($workspace->name_bn, $workspace->name_en)],
            [self::label('branch'), self::name($workspace->branch_bn, $workspace->branch_en)],
            ...$rows,
        ]];
    }

    /**
     * @param  list<int>  $widths
     * @param  list<string>  $headings  label keys
     * @param  list<list<mixed>>  $rows
     * @return array{name: string, widths: list<int>, header: bool, rows: list<list<mixed>>}
     */
    private static function table(string $sheet, array $widths, array $headings, array $rows): array
    {
        return ['name' => __('sales_exports.sheets.'.$sheet), 'widths' => $widths, 'header' => true, 'rows' => [
            array_map(fn (string $key): array => Xlsx::heading(self::label($key)), $headings),
            ...$rows,
        ]];
    }

    private static function label(string $key): string
    {
        return __('sales_exports.labels.'.$key);
    }

    private static function name(string $bangla, ?string $english): string
    {
        return app()->getLocale() === 'en' ? $english ?? $bangla : $bangla;
    }
}
