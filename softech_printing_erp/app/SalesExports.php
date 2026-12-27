<?php

namespace App;

use Carbon\CarbonImmutable;
use Generator;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;

/**
 * Spreadsheet rows of one branch's bills and dues, so a shop can take its own records with it, also after its plan has
 * run out. Rows are produced one at a time.
 */
final class SalesExports
{
    /** @return Generator<int, list<string>> */
    public static function invoices(object $workspace, bool $withPhones): Generator
    {
        yield self::headings('invoices');
        foreach (InvoicePayments::addBalance(self::bills($workspace), $workspace)->cursor() as $invoice) {
            $balance = InvoicePayments::balance($invoice);
            $void = $invoice->state === 'void';
            yield [$invoice->invoice_no, self::date($invoice->issued_at), self::text($invoice->name), self::phone($withPhones ? $invoice->phone : null),
                Money::decimal((string) $invoice->total), $balance['received'], $void ? '0.00' : $balance['due'], __('sales_exports.state.'.($void ? 'void' : 'posted'))];
        }
    }

    /** @return Generator<int, list<string>> */
    public static function dues(object $workspace, bool $withPhones): Generator
    {
        yield self::headings('dues');
        foreach (InvoicePayments::addBalance(self::bills($workspace), $workspace, onlyDue: true)->cursor() as $invoice) {
            yield [self::text($invoice->name), self::phone($withPhones ? $invoice->phone : null), $invoice->invoice_no,
                self::date($invoice->issued_at), Money::decimal((string) $invoice->total), InvoicePayments::balance($invoice)['due']];
        }
    }

    /**
     * A Bangladeshi mobile number written the way people read it. The hyphen also keeps a spreadsheet from showing it
     * as one large number.
     */
    public static function phone(?string $phone): string
    {
        return preg_match('/\A(?:\+88)?(01[0-9]{3})([0-9]{6})\z/', $phone ?? '', $parts) === 1 ? $parts[1].'-'.$parts[2] : self::text($phone);
    }

    /**
     * Text a person typed, made safe to open in a spreadsheet: a value that would be read as a formula gets a quote mark
     * in front of it.
     */
    public static function text(?string $value): string
    {
        $value ??= '';

        return preg_match('/\A[=+\-@\t\r]/', $value) === 1 ? "'".$value : $value;
    }

    private static function bills(object $workspace): Builder
    {
        return SalesInvoices::query($workspace)->leftJoin('customers', function (JoinClause $join): void {
            $join->on('customers.tenant_id', '=', 'invoices.tenant_id')->on('customers.id', '=', 'invoices.customer_id');
        })->orderBy('invoices.id')
            ->select(['invoices.id', 'invoices.invoice_no', 'invoices.issued_at', 'invoices.total', 'invoices.state', 'customers.name', 'customers.phone']);
    }

    /** @return list<string> */
    private static function headings(string $report): array
    {
        return array_values((array) __('sales_exports.'.$report));
    }

    private static function date(string $utc): string
    {
        return CarbonImmutable::parse($utc, 'UTC')->setTimezone(Cashbook::TIMEZONE)->format('Y-m-d H:i');
    }
}
