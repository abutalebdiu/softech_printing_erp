<?php

namespace App;

use Carbon\CarbonImmutable;
use Generator;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;

/**
 * Spreadsheet rows of one branch's bills and dues, so a shop can take its own records with it, also after its plan has
 * run out. Rows are produced one at a time. The records feed both the CSV file and the Excel workbook.
 */
final class SalesExports
{
    /** @return Generator<int, list<string>> */
    public static function invoices(object $workspace, bool $withPhones): Generator
    {
        yield self::headings('invoices');
        foreach (self::invoiceRecords($workspace, $withPhones) as $bill) {
            yield [$bill['number'], substr($bill['issuedAt'], 0, 16), self::text($bill['customer']), self::text($bill['phone']),
                $bill['total'], $bill['received'], $bill['due'], $bill['state']];
        }
    }

    /** @return Generator<int, list<string>> */
    public static function dues(object $workspace, bool $withPhones): Generator
    {
        yield self::headings('dues');
        foreach (self::dueRecords($workspace, $withPhones) as $bill) {
            yield [self::text($bill['customer']), self::text($bill['phone']), $bill['number'], substr($bill['issuedAt'], 0, 16),
                $bill['total'], $bill['due']];
        }
    }

    /**
     * Every bill of the branch, the oldest first. Times are Bangladesh time and text is as it was typed.
     *
     * @return Generator<int, array{number: string, issuedAt: string, customer: ?string, phone: string, total: string, received: string, due: string, state: string}>
     */
    public static function invoiceRecords(object $workspace, bool $withPhones): Generator
    {
        foreach (InvoicePayments::addBalance(self::bills($workspace), $workspace)->cursor() as $invoice) {
            $balance = InvoicePayments::balance($invoice);
            $void = $invoice->state === 'void';
            yield [
                'number' => $invoice->invoice_no, 'issuedAt' => self::date($invoice->issued_at), 'customer' => $invoice->name,
                'phone' => self::readablePhone($withPhones ? $invoice->phone : null), 'total' => Money::decimal((string) $invoice->total),
                'received' => $balance['received'], 'due' => $void ? '0.00' : $balance['due'],
                'state' => __('sales_exports.state.'.($void ? 'void' : 'posted')),
            ];
        }
    }

    /**
     * Every bill of the branch that is not paid in full, the oldest first.
     *
     * @return Generator<int, array{customer: ?string, phone: string, number: string, issuedAt: string, total: string, due: string}>
     */
    public static function dueRecords(object $workspace, bool $withPhones): Generator
    {
        foreach (InvoicePayments::addBalance(self::bills($workspace), $workspace, onlyDue: true)->cursor() as $invoice) {
            yield [
                'customer' => $invoice->name, 'phone' => self::readablePhone($withPhones ? $invoice->phone : null),
                'number' => $invoice->invoice_no, 'issuedAt' => self::date($invoice->issued_at),
                'total' => Money::decimal((string) $invoice->total), 'due' => InvoicePayments::balance($invoice)['due'],
            ];
        }
    }

    /**
     * A Bangladeshi mobile number written the way people read it. The hyphen also keeps a spreadsheet from showing it
     * as one large number.
     */
    public static function phone(?string $phone): string
    {
        return self::text(self::readablePhone($phone));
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

    private static function readablePhone(?string $phone): string
    {
        return preg_match('/\A(?:\+88)?(01[0-9]{3})([0-9]{6})\z/', $phone ?? '', $parts) === 1 ? $parts[1].'-'.$parts[2] : $phone ?? '';
    }

    private static function bills(object $workspace): Builder
    {
        return SalesInvoices::query($workspace)->leftJoin('customers', function (JoinClause $join): void {
            $join->on('customers.tenant_id', '=', 'invoices.tenant_id')->on('customers.id', '=', 'invoices.customer_id');
        })->orderBy('invoices.id')
            ->select(['invoices.id', 'invoices.invoice_no', 'invoices.issued_at', 'invoices.total', 'invoices.state', 'customers.name', 'customers.phone']);
    }

    /** @return list<string> */
    public static function headings(string $report): array
    {
        return array_values((array) __('sales_exports.'.$report));
    }

    private static function date(string $utc): string
    {
        return CarbonImmutable::parse($utc, 'UTC')->setTimezone(Cashbook::TIMEZONE)->format('Y-m-d H:i:s');
    }
}
