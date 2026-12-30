<?php

namespace App;

use App\Models\User;
use Brick\Math\BigDecimal;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Facades\Validator as ValidatorFactory;
use Illuminate\Validation\Validator;

/**
 * Two reports for the selected branch that a counter needs every day: what was sold and taken in a period (FR-16-01,
 * FR-16-02) and who still owes money (FR-16-07). Amounts are added as exact decimals in PHP, because SQLite may turn
 * decimal text into floats. Dates are Asia/Dhaka days.
 */
final class SalesReports
{
    /** The longest period one report covers, so a request cannot read a whole history at once. */
    public const MAX_DAYS = 366;

    /** How many customers one page of the dues list shows. */
    public const DUES_LIMIT = 200;

    /** The most unpaid bills the page writes out under one name; all nameless bills share one. */
    public const DUES_BILLS = 50;

    /** The rules for a report period, shared by the page and its download. */
    public static function periodValidator(mixed $from, mixed $to): Validator
    {
        $rules = ['bail', 'required', 'date_format:Y-m-d', 'before_or_equal:'.Cashbook::today()];

        return ValidatorFactory::make(['from' => $from, 'to' => $to], ['from' => [...$rules, 'after_or_equal:1000-01-01'], 'to' => [...$rules, 'after_or_equal:from']], [
            'to.after_or_equal' => __('sales_reports.date_order'),
        ], __('sales_reports.fields'))->after(function (Validator $validator) use ($from, $to): void {
            if (! $validator->errors()->isNotEmpty() && CarbonImmutable::parse($from)->diffInDays(CarbonImmutable::parse($to)) >= self::MAX_DAYS) {
                $validator->errors()->add('to', __('sales_reports.too_long', ['days' => self::MAX_DAYS]));
            }
        });
    }

    /**
     * What was invoiced and what was taken in the period, in total, by payment method and by day. A voided bill counts on
     * the day it was issued and is taken off on the day it was voided, so a day that has passed does not change.
     *
     * @return array{
     *     totals: array{invoices: int, sales: string, voided: string, voidedBills: int, received: string, refunded: string, net: string, stillDue: string},
     *     methods: list<array{method: string, received: string, refunded: string, net: string}>,
     *     days: list<array{date: string, invoices: int, sales: string, voided: string, net: string}>,
     *     services: list<array{name_bn: string, name_en: ?string, quantity: string, sales: string}>
     * }
     */
    public static function daily(object $workspace, string $from, string $to): array
    {
        $start = CarbonImmutable::parse($from, Cashbook::TIMEZONE)->utc()->toDateTimeString();
        $end = CarbonImmutable::parse($to, Cashbook::TIMEZONE)->addDay()->utc()->toDateTimeString();
        $zero = BigDecimal::zero()->toScale(2);
        $day = fn (string $utc): string => CarbonImmutable::parse($utc, 'UTC')->setTimezone(Cashbook::TIMEZONE)->toDateString();
        $days = [];
        $blank = fn (): array => ['invoices' => 0, 'sales' => $zero, 'voided' => $zero, 'net' => $zero];
        $sales = $voided = $zero;
        $stillDue = $zero;
        $count = $voidedBills = 0;

        $listing = SalesInvoices::query($workspace)->select(['invoices.id', 'invoices.total', 'invoices.issued_at', 'invoices.state'])
            ->where('invoices.currency', 'BDT')
            ->where('invoices.issued_at', '>=', $start)->where('invoices.issued_at', '<', $end);
        $invoices = InvoicePayments::addBalance($listing, $workspace);
        foreach ($invoices->cursor() as $invoice) {
            $date = $day($invoice->issued_at);
            $days[$date] ??= $blank();
            $days[$date]['invoices']++;
            $days[$date]['sales'] = $days[$date]['sales']->plus((string) $invoice->total);
            $sales = $sales->plus((string) $invoice->total);
            if ($invoice->state === 'posted') {
                $stillDue = $stillDue->plus(BigDecimal::of(InvoicePayments::balance($invoice)['due']));
            }
            $count++;
        }

        $cancelled = SalesInvoices::query($workspace)->where('invoices.state', 'void')->where('invoices.currency', 'BDT')
            ->where('invoices.voided_at', '>=', $start)->where('invoices.voided_at', '<', $end)
            ->select(['invoices.total', 'invoices.voided_at']);
        foreach ($cancelled->cursor() as $invoice) {
            $date = $day($invoice->voided_at);
            $days[$date] ??= $blank();
            $days[$date]['voided'] = $days[$date]['voided']->plus((string) $invoice->total);
            $days[$date]['sales'] = $days[$date]['sales']->minus((string) $invoice->total);
            $voided = $voided->plus((string) $invoice->total);
            $sales = $sales->minus((string) $invoice->total);
            $voidedBills++;
        }

        $methods = [];
        $received = $refunded = $zero;
        $payments = InvoicePayments::transactions($workspace)->where('payments.paid_at', '>=', $start)->where('payments.paid_at', '<', $end)
            ->select(['payments.direction', 'payments.method', 'payments.amount', 'payments.paid_at']);
        foreach ($payments->cursor() as $payment) {
            $amount = BigDecimal::of((string) $payment->amount)->toScale(2);
            $methods[$payment->method] ??= ['received' => $zero, 'refunded' => $zero];
            $date = $day($payment->paid_at);
            $days[$date] ??= $blank();
            if ($payment->direction === 'refund') {
                $methods[$payment->method]['refunded'] = $methods[$payment->method]['refunded']->plus($amount);
                $days[$date]['net'] = $days[$date]['net']->minus($amount);
                $refunded = $refunded->plus($amount);
            } else {
                $methods[$payment->method]['received'] = $methods[$payment->method]['received']->plus($amount);
                $days[$date]['net'] = $days[$date]['net']->plus($amount);
                $received = $received->plus($amount);
            }
        }

        $byMethod = [];
        foreach (InvoicePayments::METHODS as $method) {
            if (isset($methods[$method])) {
                $byMethod[] = [
                    'method' => $method, 'received' => (string) $methods[$method]['received'], 'refunded' => (string) $methods[$method]['refunded'],
                    'net' => (string) $methods[$method]['received']->minus($methods[$method]['refunded']),
                ];
            }
        }
        krsort($days);
        $byDay = [];
        foreach ($days as $date => $figures) {
            $byDay[] = ['date' => $date, 'invoices' => $figures['invoices'], 'sales' => (string) $figures['sales'],
                'voided' => (string) $figures['voided'], 'net' => (string) $figures['net']];
        }

        return [
            'totals' => [
                'invoices' => $count, 'sales' => (string) $sales, 'voided' => (string) $voided, 'voidedBills' => $voidedBills,
                'received' => (string) $received, 'refunded' => (string) $refunded,
                'net' => (string) $received->minus($refunded), 'stillDue' => (string) $stillDue,
            ],
            'methods' => $byMethod,
            'days' => $byDay,
            'services' => self::services($workspace, $start, $end),
        ];
    }

    /**
     * Sales by service: the lines of the invoices issued in the period, less the lines of the invoices voided in it, so
     * the services add up to the total sales. The biggest amount comes first.
     *
     * @return list<array{name_bn: string, name_en: ?string, quantity: string, sales: string}>
     */
    private static function services(object $workspace, string $start, string $end): array
    {
        $services = [];
        foreach (['invoices.issued_at', 'invoices.voided_at'] as $column) {
            $lines = SalesInvoices::query($workspace)->where('invoices.currency', 'BDT')
                ->where($column, '>=', $start)->where($column, '<', $end)
                ->join('invoice_items', function (JoinClause $join): void {
                    $join->on('invoice_items.tenant_id', '=', 'invoices.tenant_id')->on('invoice_items.invoice_id', '=', 'invoices.id');
                })->orderBy('invoice_items.id')
                ->select(['invoice_items.service_id', 'invoice_items.label_snapshot', 'invoice_items.label_en_snapshot',
                    'invoice_items.quantity', 'invoice_items.line_total', 'invoice_items.discount']);
            $voided = $column === 'invoices.voided_at';
            if ($voided) {
                $lines->where('invoices.state', 'void');
            }
            foreach ($lines->cursor() as $line) {
                $key = $line->service_id === null ? 'label:'.$line->label_snapshot : 'service:'.$line->service_id;
                $row = $services[$key] ?? ['quantity' => BigDecimal::zero()->toScale(3), 'sales' => BigDecimal::zero()->toScale(2)];
                $quantity = BigDecimal::of((string) $line->quantity);
                $amount = BigDecimal::of((string) $line->line_total)->minus((string) $line->discount);
                $services[$key] = [
                    // The newest line gives the name, so a renamed service shows its current name.
                    'name_bn' => $line->label_snapshot, 'name_en' => $line->label_en_snapshot,
                    'quantity' => $voided ? $row['quantity']->minus($quantity) : $row['quantity']->plus($quantity),
                    'sales' => $voided ? $row['sales']->minus($amount) : $row['sales']->plus($amount),
                ];
            }
        }
        // A bill made and voided inside the period leaves nothing behind.
        $services = array_filter($services, fn (array $row): bool => ! $row['sales']->isZero() || ! $row['quantity']->isZero());
        usort($services, fn (array $a, array $b): int => $b['sales']->compareTo($a['sales']) ?: strcmp($a['name_bn'], $b['name_bn']));

        return array_map(fn (array $row): array => [...$row, 'quantity' => (string) $row['quantity'], 'sales' => (string) $row['sales']], $services);
    }

    /**
     * Whether this person may see customers' phone numbers: the same rule as for the customer pages, read from the last
     * plan once it has run out, because collecting what is owed needs the number.
     */
    public static function maySeePhones(User $user, int $tenant): bool
    {
        $term = SubscriptionAccess::effective($tenant) ?? SubscriptionAccess::lapsed($tenant);

        return SubscriptionAccess::hasModule($term, 'M12') && TenantRoles::canUseDocumentTools($user, $tenant);
    }

    /**
     * Everyone who owes money on a posted invoice, the biggest balance first, with each unpaid invoice. A phone number
     * is given only when $withPhones is true, and a link to the customer's page only when $withLinks is.
     *
     * @return array{
     *     total: string, invoices: int, customers: int, shown: int, page: int, pages: int,
     *     rows: list<array{id: int|null, name: string|null, phone: string|null, url: string|null, due: string, oldest: string, invoices: list<array{id: int, number: string, issuedAt: string, total: string, due: string, url: string}>}>
     * }
     */
    public static function dues(object $workspace, bool $withPhones = false, bool $withLinks = false, int $page = 1): array
    {
        $zero = BigDecimal::zero()->toScale(2);
        $listing = SalesInvoices::query($workspace)
            ->select(['invoices.id', 'invoices.invoice_no', 'invoices.total', 'invoices.issued_at', 'invoices.customer_id', 'customers.name', 'customers.phone'])
            ->where('invoices.currency', 'BDT')
            ->leftJoin('customers', function ($join): void {
                $join->on('customers.tenant_id', '=', 'invoices.tenant_id')->on('customers.id', '=', 'invoices.customer_id');
            })
            ->orderBy('invoices.issued_at')->orderBy('invoices.id');
        $query = InvoicePayments::addBalance($listing, $workspace, onlyDue: true);

        $groups = [];
        $total = $zero;
        $invoices = 0;
        foreach ($query->cursor() as $invoice) {
            $due = BigDecimal::of(InvoicePayments::balance($invoice)['due']);
            $key = $invoice->customer_id === null ? 'walk-in' : 'c'.$invoice->customer_id;
            $groups[$key] ??= [
                'id' => $invoice->customer_id === null ? null : (int) $invoice->customer_id, 'name' => $invoice->name,
                'phone' => $withPhones ? $invoice->phone : null,
                'url' => $withLinks && $invoice->customer_id !== null ? route('customers.edit', $invoice->customer_id) : null,
                'due' => $zero, 'oldest' => CarbonImmutable::parse($invoice->issued_at, 'UTC')->setTimezone(Cashbook::TIMEZONE)->toDateString(), 'invoices' => [],
            ];
            $groups[$key]['due'] = $groups[$key]['due']->plus($due);
            $groups[$key]['invoices'][] = [
                'id' => (int) $invoice->id, 'number' => $invoice->invoice_no,
                'issuedAt' => CarbonImmutable::parse($invoice->issued_at, 'UTC')->toIso8601String(),
                'total' => (string) BigDecimal::of((string) $invoice->total)->toScale(2), 'due' => (string) $due, 'url' => route('invoices.show', $invoice->id),
            ];
            $total = $total->plus($due);
            $invoices++;
        }

        $rows = array_values($groups);
        usort($rows, fn (array $a, array $b): int => $b['due']->compareTo($a['due']) ?: strcmp($a['oldest'], $b['oldest']));
        $pages = max(1, (int) ceil(count($rows) / self::DUES_LIMIT));
        $page = min(max(1, $page), $pages);
        $shown = array_slice($rows, ($page - 1) * self::DUES_LIMIT, self::DUES_LIMIT);

        return [
            'total' => (string) $total, 'invoices' => $invoices, 'customers' => count($rows), 'shown' => count($shown),
            'page' => $page, 'pages' => $pages,
            'rows' => array_map(fn (array $row): array => [...$row, 'due' => (string) $row['due']], $shown),
        ];
    }
}
