<?php

namespace App;

use Brick\Math\BigDecimal;
use Carbon\CarbonImmutable;
use Generator;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Everything a shop wrote down, in one Excel workbook, so that it has its own copy: before it leaves, or before it is
 * deleted. Every branch is in it. Uploaded files and voter lists are not; voter lists have a backup of their own.
 */
final class ShopDataExport
{
    private const DATE_TIME = 'Y-m-d H:i:s';

    /** @return string the bytes of the .xlsx file */
    public static function workbook(int $tenantId): string
    {
        $branches = DB::table('branches')->where('tenant_id', $tenantId)->orderBy('id')->pluck('name_bn', 'id');
        $sheets = [
            'customers' => [[24, 16, 28, 40, 18], self::customers($tenantId)],
            'invoices' => [[20, 16, 18, 30, 16, 14, 14, 14, 12], self::bills($tenantId, $branches, 'invoiceRecords')],
            'dues' => [[20, 30, 16, 16, 18, 14, 14], self::bills($tenantId, $branches, 'dueRecords')],
            'lines' => [[16, 36, 12, 14, 12, 12, 14], self::lines($tenantId)],
            'payments' => [[20, 16, 18, 10, 14, 14, 20], self::payments($tenantId, $branches)],
            'jobs' => [[20, 16, 18, 30, 16, 14, 18, 40], self::jobs($tenantId, $branches)],
            'services' => [[24, 16, 30, 30, 12, 14, 14], self::services($tenantId)],
            'expenses' => [[20, 14, 24, 40, 14, 14, 12], self::expenses($tenantId, $branches)],
            'purchases' => [[20, 16, 18, 30, 20, 14, 12], self::purchases($tenantId, $branches)],
            'stock' => [[20, 16, 36, 12, 14], self::stock($tenantId, $branches)],
            'staff' => [[24, 30, 16, 12], self::staff($tenantId)],
            'employees' => [[20, 24, 18, 16, 14, 14, 14], self::employees($tenantId, $branches)],
            'attendance' => [[20, 24, 14, 14], self::attendance($tenantId, $branches)],
            'salaries' => [[20, 24, 14, 12, 12, 14, 12, 12, 14, 14, 20, 30, 12], self::salaries($tenantId, $branches)],
        ];

        return Xlsx::workbook(array_map(fn (string $key, array $sheet): array => [
            'name' => __('shop_export.sheets.'.$key),
            'widths' => $sheet[0],
            'header' => true,
            'rows' => self::titled($key, $sheet[1]),
        ], array_keys($sheets), $sheets), app()->getLocale() === 'bn' ? 'Nirmala UI' : 'Calibri');
    }

    /** @param iterable<list<mixed>> $rows */
    private static function titled(string $sheet, iterable $rows): Generator
    {
        yield array_map(Xlsx::heading(...), array_values((array) __('shop_export.headings.'.$sheet)));
        yield from $rows;
    }

    private static function customers(int $tenantId): Generator
    {
        foreach (DB::table('customers')->where('tenant_id', $tenantId)->orderBy('id')->cursor() as $row) {
            yield [$row->name, SalesExports::phone($row->phone), $row->email, $row->address, self::moment($row->created_at)];
        }
    }

    /**
     * The bills, or only those with money due, as the sales downloads already count them, one branch after another.
     *
     * @param  Collection<int, string>  $branches
     * @param  'invoiceRecords'|'dueRecords'  $records
     */
    private static function bills(int $tenantId, Collection $branches, string $records): Generator
    {
        foreach ($branches as $id => $name) {
            foreach (SalesExports::{$records}((object) ['tenant_id' => $tenantId, 'branch_id' => $id], true) as $bill) {
                yield $records === 'dueRecords'
                    ? [$name, $bill['customer'], $bill['phone'], $bill['number'], Xlsx::date($bill['issuedAt']), Xlsx::amount($bill['total']),
                        Xlsx::amount($bill['due'])]
                    : [$name, $bill['number'], Xlsx::date($bill['issuedAt']), $bill['customer'], $bill['phone'], Xlsx::amount($bill['total']),
                        Xlsx::amount($bill['received']), Xlsx::amount($bill['due']), $bill['state']];
            }
        }
    }

    private static function lines(int $tenantId): Generator
    {
        $query = DB::table('invoice_items')->join('invoices', function (JoinClause $join): void {
            $join->on('invoices.id', '=', 'invoice_items.invoice_id')->on('invoices.tenant_id', '=', 'invoice_items.tenant_id');
        })->where('invoice_items.tenant_id', $tenantId)->orderBy('invoice_items.id')
            ->select('invoices.invoice_no', 'invoice_items.label_snapshot', 'invoice_items.quantity', 'invoice_items.unit_price',
                'invoice_items.discount', 'invoice_items.tax', 'invoice_items.line_total');
        foreach ($query->cursor() as $row) {
            yield [$row->invoice_no, $row->label_snapshot, Xlsx::number((string) $row->quantity), self::money($row->unit_price),
                self::money($row->discount), self::money($row->tax), self::money($row->line_total)];
        }
    }

    /** @param Collection<int, string> $branches */
    private static function payments(int $tenantId, Collection $branches): Generator
    {
        $query = self::withInvoice('payments', $tenantId)->orderBy('payments.id')
            ->select('payments.branch_id', 'invoices.invoice_no', 'payments.paid_at', 'payments.direction', 'payments.method',
                'payments.amount', 'payments.external_ref');
        foreach ($query->cursor() as $row) {
            yield [$branches[$row->branch_id] ?? '', $row->invoice_no, self::moment($row->paid_at), __('sales_exports.cash_type.'.$row->direction),
                __('sales_exports.method.'.$row->method), self::money($row->amount), $row->external_ref];
        }
    }

    private static function withInvoice(string $table, int $tenantId): Builder
    {
        return DB::table($table)->join('invoices', function (JoinClause $join) use ($table): void {
            $join->on('invoices.id', '=', $table.'.invoice_id')->on('invoices.tenant_id', '=', $table.'.tenant_id');
        })->where($table.'.tenant_id', $tenantId);
    }

    /** @param Collection<int, string> $branches */
    private static function jobs(int $tenantId, Collection $branches): Generator
    {
        $query = DB::table('service_jobs')->leftJoin('customers', function (JoinClause $join): void {
            $join->on('customers.id', '=', 'service_jobs.customer_id')->on('customers.tenant_id', '=', 'service_jobs.tenant_id');
        })->where('service_jobs.tenant_id', $tenantId)->orderBy('service_jobs.id')
            ->select('service_jobs.branch_id', 'service_jobs.job_no', 'service_jobs.created_at', 'customers.name', 'customers.phone',
                'service_jobs.status', 'service_jobs.due_at', 'service_jobs.notes');
        foreach ($query->cursor() as $row) {
            yield [$branches[$row->branch_id] ?? '', $row->job_no, self::moment($row->created_at), $row->name, SalesExports::phone($row->phone),
                __('shop_export.job_status.'.$row->status), $row->due_at === null ? null : self::moment($row->due_at), $row->notes];
        }
    }

    private static function services(int $tenantId): Generator
    {
        $query = DB::table('services')->join('service_categories', function (JoinClause $join): void {
            $join->on('service_categories.id', '=', 'services.category_id')->on('service_categories.tenant_id', '=', 'services.tenant_id');
        })->where('services.tenant_id', $tenantId)->orderBy('service_categories.sort_order')->orderBy('services.id')
            ->select('service_categories.name_bn as category', 'services.code', 'services.name_bn', 'services.name_en', 'services.unit',
                'services.base_price', 'services.unit_cost');
        foreach ($query->cursor() as $row) {
            yield [$row->category, $row->code, $row->name_bn, $row->name_en, $row->unit, self::money($row->base_price),
                $row->unit_cost === null ? null : self::money($row->unit_cost)];
        }
    }

    /** @param Collection<int, string> $branches */
    private static function expenses(int $tenantId, Collection $branches): Generator
    {
        $query = DB::table('expenses')->join('accounts', function (JoinClause $join): void {
            $join->on('accounts.id', '=', 'expenses.account_id')->on('accounts.tenant_id', '=', 'expenses.tenant_id');
        })->where('expenses.tenant_id', $tenantId)->orderBy('expenses.id')
            ->select('expenses.branch_id', 'expenses.expense_date', 'accounts.name_bn as account', 'expenses.description', 'expenses.amount',
                'expenses.method', 'expenses.state');
        foreach ($query->cursor() as $row) {
            yield [$branches[$row->branch_id] ?? '', Xlsx::date(substr((string) $row->expense_date, 0, 10)), $row->account, $row->description,
                self::money($row->amount), __('sales_exports.method.'.$row->method), __('shop_export.expense_state.'.$row->state)];
        }
    }

    /** @param Collection<int, string> $branches */
    private static function purchases(int $tenantId, Collection $branches): Generator
    {
        $query = DB::table('purchases')->where('tenant_id', $tenantId)->orderBy('id');
        foreach ($query->cursor() as $row) {
            yield [$branches[$row->branch_id] ?? '', $row->purchase_no, self::moment($row->purchased_at), $row->supplier_name_snapshot,
                $row->supplier_reference, self::money($row->total), __('shop_export.purchase_state.'.$row->state)];
        }
    }

    /**
     * What each branch has of each product it ever moved.
     *
     * @param  Collection<int, string>  $branches
     */
    private static function stock(int $tenantId, Collection $branches): Generator
    {
        $products = DB::table('products')->where('tenant_id', $tenantId)->orderBy('id')->get(['id', 'sku', 'name_bn', 'unit'])->keyBy('id');
        foreach ($branches as $id => $name) {
            $held = StockMovements::withBalance(StockMovements::query((object) ['tenant_id' => $tenantId, 'branch_id' => $id]))
                ->addSelect('stock_movements.product_id')->groupBy('stock_movements.product_id')->orderBy('stock_movements.product_id')->get();
            foreach ($held as $row) {
                $product = $products[$row->product_id];
                yield [$name, $product->sku, $product->name_bn, $product->unit,
                    Xlsx::number((string) BigDecimal::of((string) $row->on_hand_minor)->withPointMovedLeft(3)->toScale(3))];
            }
        }
    }

    private static function staff(int $tenantId): Generator
    {
        $query = DB::table('memberships')->join('users', 'users.id', '=', 'memberships.user_id')
            ->where('memberships.tenant_id', $tenantId)->orderBy('memberships.id')
            ->select('users.name', 'users.email', 'users.phone', 'memberships.status');
        foreach ($query->cursor() as $row) {
            yield [$row->name, $row->email, SalesExports::phone($row->phone), __('shop_export.staff_status.'.$row->status)];
        }
    }

    /** @param Collection<int, string> $branches */
    private static function employees(int $tenantId, Collection $branches): Generator
    {
        foreach (DB::table('employees')->where('tenant_id', $tenantId)->orderBy('id')->cursor() as $row) {
            yield [$branches[$row->branch_id] ?? '', $row->name, $row->designation, SalesExports::phone($row->phone), self::money($row->monthly_salary),
                self::day($row->joined_on), self::day($row->left_on)];
        }
    }

    /** @param Collection<int, string> $branches */
    private static function attendance(int $tenantId, Collection $branches): Generator
    {
        $query = DB::table('attendance')->join('employees', function (JoinClause $join): void {
            $join->on('employees.id', '=', 'attendance.employee_id')->on('employees.tenant_id', '=', 'attendance.tenant_id');
        })->where('attendance.tenant_id', $tenantId)->orderBy('attendance.day')->orderBy('attendance.employee_id')
            ->select('attendance.branch_id', 'employees.name', 'attendance.day', 'attendance.state');
        foreach ($query->cursor() as $row) {
            yield [$branches[$row->branch_id] ?? '', $row->name, self::day($row->day), __('shop_export.attendance_state.'.$row->state)];
        }
    }

    /** @param Collection<int, string> $branches */
    private static function salaries(int $tenantId, Collection $branches): Generator
    {
        $query = DB::table('payroll_entries')->join('employees', function (JoinClause $join): void {
            $join->on('employees.id', '=', 'payroll_entries.employee_id')->on('employees.tenant_id', '=', 'payroll_entries.tenant_id');
        })->where('payroll_entries.tenant_id', $tenantId)->orderBy('payroll_entries.id')->select('payroll_entries.*', 'employees.name');
        foreach ($query->cursor() as $row) {
            yield [$branches[$row->branch_id] ?? '', $row->name, self::moment($row->created_at), __('shop_export.pay_kind.'.$row->kind),
                $row->month === null ? null : substr((string) $row->month, 0, 7), self::money($row->gross), self::money($row->bonus),
                self::money($row->deduction), self::money($row->advance_adjusted), self::money($row->amount),
                __('sales_exports.method.'.$row->method), $row->note,
                __('shop_export.expense_state.'.($row->cancelled_at === null ? 'posted' : 'reversed'))];
        }
    }

    /** @return array{type: string, value: string}|null */
    private static function day(?string $day): ?array
    {
        return $day === null ? null : Xlsx::date(substr($day, 0, 10));
    }

    /** @return array{type: string, value: string} */
    private static function money(int|float|string $amount): array
    {
        return Xlsx::amount((string) BigDecimal::of((string) $amount)->toScale(2));
    }

    /**
     * A moment kept in UTC, shown in Bangladesh time.
     *
     * @return array{type: string, value: string}
     */
    private static function moment(string $utc): array
    {
        return Xlsx::date(CarbonImmutable::parse($utc, 'UTC')->setTimezone(Cashbook::TIMEZONE)->format(self::DATE_TIME));
    }
}
