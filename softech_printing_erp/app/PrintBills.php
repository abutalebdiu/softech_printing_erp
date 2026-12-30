<?php

namespace App;

use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * The bill and the money of a print order (M13 with M14). Anyone who works in the shop may take the money, whatever
 * their job, and nothing has to be set up first: a saved price is filled in, and one that is not saved is typed on the
 * bill. No service list and no customer record is needed. Refunds and voiding stay with those who may do them on any
 * invoice.
 */
final class PrintBills
{
    /** A kind is a paper size in black and white or in colour, such as `A4_bw`. @return list<string> */
    public static function kinds(): array
    {
        return collect(PrintOrders::PAPERS)->flatMap(fn (string $paper): array => [$paper.'_bw', $paper.'_colour'])->all();
    }

    /** Bills need print orders (M11 and M14) and sales and accounting (M13) in the shop's plan. */
    public static function allowed(int $tenantId): bool
    {
        return PrintOrders::allowed($tenantId) && SubscriptionAccess::hasModule(SubscriptionAccess::effective($tenantId), 'M13');
    }

    public static function canBill(User $user, int $tenantId): bool
    {
        return self::allowed($tenantId) && SalesInvoices::canTakeMoney($user, $tenantId, SubscriptionAccess::effective($tenantId));
    }

    public static function workspace(Request $request): object
    {
        $workspace = WorkspaceAccess::selected($request);
        abort_if($workspace === null, 404);
        abort_unless(self::canBill($request->user(), $workspace->tenant_id), 403);

        return $workspace;
    }

    /** @return array<string, string> the saved price of one page by kind; a kind with no price is left out */
    public static function prices(int $tenantId): array
    {
        $settings = json_decode(DB::table('tenants')->where('id', $tenantId)->value('settings') ?? '[]', true);

        return $settings['print_prices'] ?? [];
    }

    /**
     * The shop's own price list for printing, set by an owner or a manager. Nothing depends on it.
     *
     * @param  array<string, ?string>  $prices
     */
    public static function savePrices(object $workspace, User $actor, array $prices): void
    {
        abort_unless(ServiceJobs::canManage($actor, $workspace->tenant_id), 403);
        $kept = [];
        foreach (self::kinds() as $kind) {
            if (($prices[$kind] ?? '') !== '') {
                $kept[$kind] = Money::decimal($prices[$kind]);
            }
        }

        DB::transaction(function () use ($workspace, $actor, $kept): void {
            $tenant = DB::table('tenants')->where('id', $workspace->tenant_id)->lockForUpdate()->first(['settings']);
            $settings = [...json_decode($tenant->settings ?? '[]', true), 'print_prices' => $kept];
            DB::table('tenants')->where('id', $workspace->tenant_id)
                ->update(['settings' => json_encode($settings, JSON_THROW_ON_ERROR), 'updated_at' => now()]);
            AuditLog::append('print.prices_saved', 'tenant', $workspace->tenant_id, $workspace->tenant_id, $actor->getKey(), ['prices' => $kept]);
        });
    }

    /** The live bill of an order with what has come in for it; null when it has none or its bill was voided. */
    public static function invoice(object $workspace, object $order): ?object
    {
        if ($order->invoice_id === null) {
            return null;
        }
        $query = SalesInvoices::query($workspace)->where('invoices.id', $order->invoice_id)->where('invoices.state', 'posted')
            ->select(['invoices.*']);

        return InvoicePayments::addBalance($query, $workspace)->first();
    }

    /** What is still owed for an order: `unbilled` with no bill, and null when nothing is or the shop keeps no bills. */
    public static function owed(object $workspace, object $order): ?string
    {
        if (! self::allowed($workspace->tenant_id)) {
            return null;
        }
        $invoice = self::invoice($workspace, $order);
        if ($invoice === null) {
            return 'unbilled';
        }
        $due = InvoicePayments::balance($invoice)['due'];

        return $due === '0.00' ? null : $due;
    }

    /** The orders of the branch, of any day, that were printed and are not fully paid for. */
    public static function unpaid(object $workspace): Builder
    {
        $linked = fn (): Builder => DB::table('invoices')->select('invoices.id')
            ->whereColumn('invoices.tenant_id', 'queue_tokens.tenant_id')
            ->whereColumn('invoices.id', 'queue_tokens.invoice_id');

        return PrintOrders::query($workspace)->where('queue_tokens.state', '!=', 'unclaimed')
            ->whereExists(fn (Builder $jobs): Builder => self::printed($jobs))
            ->where(fn (Builder $money): Builder => $money->whereNull('queue_tokens.invoice_id')
                ->orWhereExists($linked()->where('invoices.state', '!=', 'posted'))
                ->orWhereExists(InvoicePayments::addBalance($linked(), $workspace, true)));
    }

    /**
     * Which of these orders had something printed, or printed again, after their bill was made. The bill does not
     * cover it, so it is shown: an order has one bill, and more money is taken as a counter sale.
     *
     * @param  list<int>  $ids
     * @return list<int>
     */
    public static function printedAfterBill(object $workspace, array $ids): array
    {
        return PrintOrders::query($workspace)->whereIn('queue_tokens.id', $ids)
            ->join('invoices', function (JoinClause $join): void {
                $join->on('invoices.tenant_id', '=', 'queue_tokens.tenant_id')->on('invoices.id', '=', 'queue_tokens.invoice_id')
                    ->where('invoices.state', '=', 'posted');
            })->whereExists(fn (Builder $jobs): Builder => self::printed($jobs)->whereColumn('print_jobs.completed_at', '>', 'invoices.issued_at'))
            ->pluck('queue_tokens.id')->map(fn (mixed $id): int => (int) $id)->all();
    }

    /**
     * Where the money of each order stands, for a list. An order with nothing printed is left out.
     *
     * @param  list<int>  $ids
     * @return array<int, array{state: string, due: ?string, more?: true}>
     */
    public static function states(object $workspace, array $ids): array
    {
        if ($ids === []) {
            return [];
        }
        $query = PrintOrders::query($workspace)->whereIn('queue_tokens.id', $ids)
            ->whereExists(fn (Builder $jobs): Builder => self::printed($jobs))
            ->leftJoin('invoices', function (JoinClause $join): void {
                $join->on('invoices.tenant_id', '=', 'queue_tokens.tenant_id')->on('invoices.id', '=', 'queue_tokens.invoice_id')
                    ->where('invoices.state', '=', 'posted');
            })->select(['queue_tokens.id', 'invoices.id as invoice', 'invoices.total']);
        $states = [];
        $more = self::printedAfterBill($workspace, $ids);
        foreach (InvoicePayments::addBalance($query, $workspace)->get() as $row) {
            $due = $row->invoice === null ? null : InvoicePayments::balance($row)['due'];
            $states[(int) $row->id] = match (true) {
                $due === null => ['state' => 'unbilled', 'due' => null],
                $due === '0.00' => ['state' => 'paid', 'due' => null],
                default => ['state' => 'due', 'due' => $due],
            } + (in_array((int) $row->id, $more, true) ? ['more' => true] : []);
        }

        return $states;
    }

    /**
     * How many pages were printed for each order, copies counted; null where a file's pages are not known.
     *
     * @param  list<int>  $ids
     * @return array<int, ?int>
     */
    public static function pageCounts(object $workspace, array $ids): array
    {
        return DB::table('print_jobs')->where('tenant_id', $workspace->tenant_id)->whereIn('queue_token_id', $ids)->where('state', 'printed')
            ->get(['queue_token_id', 'copies', 'settings'])->groupBy('queue_token_id')
            ->map(function (Collection $jobs): ?int {
                $pages = $jobs->map(fn (object $job): ?int => self::pages($job));

                return $pages->contains(null) ? null : (int) $pages->sum();
            })->all();
    }

    /**
     * Everything the bill box of one order needs.
     *
     * @return array<string, mixed>
     */
    public static function panel(object $workspace, User $actor, object $order): array
    {
        $jobs = DB::table('print_jobs')->where('tenant_id', $workspace->tenant_id)->where('queue_token_id', $order->id)
            ->orderBy('id')->get(['state', 'copies', 'settings']);
        $invoice = self::invoice($workspace, $order);
        $printed = $jobs->where('state', 'printed');

        return [
            'number' => (int) $order->token_no,
            'name' => $order->customer_name,
            'state' => $order->state,
            'invoice' => $invoice === null ? null : self::view($workspace, $invoice),
            'printedAfterBill' => $invoice !== null && self::printedAfterBill($workspace, [(int) $order->id]) !== [],
            'lines' => $invoice === null ? self::lines($printed, self::prices($workspace->tenant_id)) : [],
            'printed' => $printed->count(),
            'unprinted' => $jobs->count() - $printed->count(),
            'extras' => $invoice === null ? self::extras($workspace) : [],
            'canSaveCustomer' => SubscriptionAccess::hasModule(SubscriptionAccess::effective($workspace->tenant_id), 'M12'),
            // One bill and one receipt for one press, however often it is sent.
            'submission' => Str::uuid()->toString(),
            'paymentKey' => Str::uuid()->toString(),
            'postUrl' => route('print-bills.post', $order->id),
            'receiveUrl' => route('print-bills.receive', $order->id),
        ];
    }

    /**
     * Makes the bill, takes what money was handed over and, when asked, marks the prints as given. Nothing of it is
     * kept unless all of it can be.
     *
     * @param  array{submission: string, payment_key: string, items: list<array<string, mixed>>, received: string, method: string, reference: ?string, give: bool, save_customer: bool}  $input
     */
    public static function post(object $workspace, User $actor, int $orderId, array $input): int
    {
        return DB::transaction(function () use ($workspace, $actor, $orderId, $input): int {
            SalesInvoices::lockWorkspace($workspace, $actor, takingMoney: true);
            abort_unless(self::allowed($workspace->tenant_id), 403);
            $order = self::locked($workspace, $orderId);
            $invoice = self::invoice($workspace, $order);
            if ($invoice !== null) {
                // The same send again (a slow line, a second press) gets the same bill.
                if ($invoice->counter_key !== $input['submission']) {
                    throw ValidationException::withMessages(['bill' => __('orders.billed')]);
                }
                $id = (int) $invoice->id;
            } else {
                $id = self::bill($workspace, $actor, $order, $input);
            }
            if (Money::minor($input['received']) > 0) {
                self::take($workspace, $actor, $id, $input);
            }
            if ($input['give']) {
                PrintOrders::done($workspace, $orderId, $actor->getKey(), unpaidOk: true);
            }

            return $id;
        }, 3);
    }

    /**
     * Money for a bill that is already made.
     *
     * @param  array{payment_key: string, received: string, method: string, reference: ?string, give: bool}  $input
     */
    public static function receive(object $workspace, User $actor, int $orderId, array $input): void
    {
        DB::transaction(function () use ($workspace, $actor, $orderId, $input): void {
            SalesInvoices::lockWorkspace($workspace, $actor, takingMoney: true);
            abort_unless(self::allowed($workspace->tenant_id), 403);
            $invoice = self::invoice($workspace, self::locked($workspace, $orderId));
            if ($invoice === null) {
                throw ValidationException::withMessages(['bill' => __('orders.no_bill')]);
            }
            self::take($workspace, $actor, (int) $invoice->id, $input);
            if ($input['give']) {
                PrintOrders::done($workspace, $orderId, $actor->getKey(), unpaidOk: true);
            }
        }, 3);
    }

    /**
     * The lines of a bill as they come from what was printed: one for each paper and colour, pages times copies.
     *
     * @param  Collection<int, object>  $jobs  the printed jobs
     * @param  array<string, string>  $prices
     * @return list<array{kind: string, label: string, label_en: string, price: ?string, quantity: ?int}>
     */
    private static function lines(Collection $jobs, array $prices): array
    {
        return $jobs->groupBy(function (object $job): string {
            $settings = json_decode($job->settings, true, flags: JSON_THROW_ON_ERROR);

            return $settings['paper'].($settings['colour'] ? '_colour' : '_bw');
        })->map(function (Collection $same, string $kind) use ($prices): array {
            $pages = $same->map(fn (object $job): ?int => self::pages($job));

            return ['kind' => $kind, ...self::label($kind), 'price' => $prices[$kind] ?? null,
                'quantity' => $pages->contains(null) ? null : (int) $pages->sum()];
        })->values()->all();
    }

    /** The pages one job put on paper, copies counted; null for a file printed outside the program. */
    private static function pages(object $job): ?int
    {
        $pages = json_decode($job->settings, true, flags: JSON_THROW_ON_ERROR)['pages'] ?? null;

        return $pages === null ? null : (int) $pages * (int) $job->copies;
    }

    /** What was printed is named by the server, so it reads the same on every bill. @return array{label: string, label_en: string} */
    private static function label(string $kind): array
    {
        [$paper, $tone] = explode('_', $kind);
        $key = $tone === 'colour' ? 'orders.line_colour' : 'orders.line_black';

        return ['label' => __($key, ['paper' => $paper], 'bn'), 'label_en' => __($key, ['paper' => $paper], 'en')];
    }

    /** @param array<string, mixed> $input */
    private static function bill(object $workspace, User $actor, object $order, array $input): int
    {
        if ($order->state === 'unclaimed') {
            throw ValidationException::withMessages(['bill' => __('orders.closed')]);
        }
        $printed = DB::table('print_jobs')->where('tenant_id', $order->tenant_id)->where('queue_token_id', $order->id)
            ->where('state', 'printed')->exists();
        if (! $printed) {
            throw ValidationException::withMessages(['bill' => __('orders.bill_after_print')]);
        }
        // A page left open while its bill was made and voided would otherwise send the old bill's number again.
        if (DB::table('invoices')->where('tenant_id', $order->tenant_id)->where('counter_key', $input['submission'])->exists()) {
            throw ValidationException::withMessages(['bill' => __('orders.stale')]);
        }
        $customer = $input['save_customer'] ? self::customer($workspace, $actor, $order) : null;
        $id = SalesInvoices::postPrint($workspace, $actor, self::priced($workspace, $input['items']), $customer, $input['submission'],
            $input['received'], $input['rest'] ?? null);
        DB::table('queue_tokens')->where('id', $order->id)->update(['invoice_id' => $id, 'updated_at' => now()]);
        AuditLog::append('print.order_billed', 'queue_token', $order->id, $workspace->tenant_id, $actor->getKey(), [
            'branch_id' => $workspace->branch_id, 'invoice_id' => $id,
        ]);

        return $id;
    }

    /** @param array{payment_key: string, received: string, method: string, reference: ?string} $input */
    private static function take(object $workspace, User $actor, int $invoice, array $input): void
    {
        InvoicePayments::receive($workspace, $actor, $invoice, [
            'amount' => $input['received'], 'method' => $input['method'], 'reference' => $input['reference'],
            'idempotency_key' => $input['payment_key'],
        ]);
    }

    /**
     * @param  list<array<string, mixed>>  $items
     * @return list<array{service_id: ?int, label: string, label_en: ?string, unit: string, quantity: string, price: string}>
     */
    private static function priced(object $workspace, array $items): array
    {
        $services = ServiceJobs::catalog($workspace)->whereIn('services.id', array_filter(array_column($items, 'service_id')))
            ->get(['services.id', 'services.name_bn', 'services.name_en', 'services.unit'])->keyBy('id');

        return array_map(function (array $item) use ($services): array {
            $line = ['quantity' => $item['quantity'], 'price' => $item['price']];
            if (($item['kind'] ?? null) !== null) {
                return [...$line, ...self::label($item['kind']), 'service_id' => null, 'unit' => 'page'];
            }
            if (($item['service_id'] ?? null) === null) {
                return [...$line, 'service_id' => null, 'label' => $item['label'], 'label_en' => null, 'unit' => 'item'];
            }
            $service = $services->get($item['service_id']);
            if ($service === null) {
                throw ValidationException::withMessages(['items' => __('orders.service_unavailable')]);
            }

            return [...$line, 'service_id' => (int) $service->id, 'label' => $service->name_bn, 'label_en' => $service->name_en, 'unit' => $service->unit];
        }, $items);
    }

    /** The order's own name and number as a customer, so that what is owed has a name in the dues. */
    private static function customer(object $workspace, User $actor, object $order): ?int
    {
        if (! SubscriptionAccess::hasModule(SubscriptionAccess::effective($workspace->tenant_id), 'M12')) {
            return null;
        }
        $known = CustomerProfiles::query($workspace)->whereNull('archived_at')->where('name', $order->customer_name)
            ->where('phone', $order->customer_mobile)->orderBy('id')->value('id');

        return $known !== null ? (int) $known : CustomerProfiles::save($workspace, $actor->getKey(), [
            'name' => $order->customer_name, 'phone' => $order->customer_mobile, 'email' => null, 'address' => null,
        ], null, null, sharedPhone: true);
    }

    /** The shop's services, to add to a bill with their price filled in. A shop with none types the line instead. */
    private static function extras(object $workspace): Collection
    {
        return ServiceJobs::catalog($workspace)->orderBy('services.name_bn')->orderBy('services.id')->limit(100)
            ->get(['services.id', 'services.name_bn', 'services.name_en', 'services.base_price'])
            ->map(fn (object $service): array => [
                'id' => (int) $service->id, 'name_bn' => $service->name_bn, 'name_en' => $service->name_en,
                'price' => Money::decimal((string) $service->base_price),
            ]);
    }

    /** A made bill, with what is needed to show and print it here. @return array<string, mixed> */
    private static function view(object $workspace, object $invoice): array
    {
        $customer = $invoice->customer_id === null ? null : CustomerProfiles::query($workspace)->where('id', $invoice->customer_id)->value('name');
        $balance = InvoicePayments::balance($invoice);

        return [
            'number' => $invoice->invoice_no,
            'issuedAt' => CarbonImmutable::parse($invoice->issued_at)->toIso8601String(),
            'customer' => $customer,
            'total' => Money::decimal((string) $invoice->total),
            'discount' => Money::decimal((string) $invoice->discount),
            'received' => $balance['received'],
            'due' => $balance['due'],
            'items' => DB::table('invoice_items')->where('tenant_id', $workspace->tenant_id)->where('invoice_id', $invoice->id)->orderBy('id')
                ->get()->map(fn (object $line): array => [
                    'name_bn' => $line->label_snapshot, 'name_en' => $line->label_en_snapshot, 'unit' => $line->unit_snapshot,
                    'quantity' => (string) $line->quantity, 'price' => Money::decimal((string) $line->unit_price),
                    'total' => Money::decimal((string) $line->line_total),
                ]),
            'letterhead' => ShopSettings::letterhead($workspace),
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en, 'branch_bn' => $workspace->branch_bn, 'branch_en' => $workspace->branch_en],
            'url' => route('invoices.show', $invoice->id),
        ];
    }

    private static function locked(object $workspace, int $id): object
    {
        $order = PrintOrders::query($workspace)->where('queue_tokens.id', $id)->lockForUpdate()->first();
        abort_if($order === null, 404);

        return $order;
    }

    private static function printed(Builder $jobs): Builder
    {
        return $jobs->select(DB::raw(1))->from('print_jobs')
            ->whereColumn('print_jobs.tenant_id', 'queue_tokens.tenant_id')
            ->whereColumn('print_jobs.queue_token_id', 'queue_tokens.id')
            ->where('print_jobs.state', 'printed');
    }
}
