<?php

namespace App;

use App\Models\User;
use Brick\Math\BigDecimal;
use Brick\Math\BigInteger;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class SalesInvoices
{
    public static function canAccess(User $user, int $tenant, ?object $term): bool
    {
        return SubscriptionAccess::hasModule($term, 'M13') && self::hasSalesRole($user, $tenant);
    }

    /** After its plan has run out, a shop still reads what it recorded: its bills, its dues and its sales report. */
    /**
     * Making a bill and taking its money is work at the counter: everyone who works in the shop may do it. Refunds,
     * voids and the accounts stay with canAccess().
     */
    public static function canTakeMoney(User $user, int $tenant, ?object $term): bool
    {
        return SubscriptionAccess::hasModule($term, 'M13') && TenantRoles::assignments($tenant, $user->getMorphClass())
            ->where('model_has_roles.model_id', $user->getKey())
            ->whereIn('roles.name', [TenantRoles::OWNER, ...TenantRoles::STAFF])->exists();
    }

    public static function canReadAfterExpiry(User $user, int $tenant): bool
    {
        return self::hasSalesRole($user, $tenant) && SubscriptionAccess::hasModule(SubscriptionAccess::lapsed($tenant), 'M13');
    }

    private static function hasSalesRole(User $user, int $tenant): bool
    {
        return TenantRoles::assignments($tenant, $user->getMorphClass())->where('model_has_roles.model_id', $user->getKey())
            ->whereIn('roles.name', [TenantRoles::OWNER, 'manager', 'cashier', 'accountant'])->exists();
    }

    public static function query(object $workspace): Builder
    {
        return DB::table('invoices')->where('invoices.tenant_id', $workspace->tenant_id)
            ->where('invoices.branch_id', $workspace->branch_id);
    }

    /** The live invoice of a job. A voided one does not count: the job can be billed again. */
    public static function forJob(object $workspace, int $job): ?int
    {
        $id = self::query($workspace)->where('service_job_id', $job)->where('invoices.state', 'posted')->value('id');

        return $id === null ? null : (int) $id;
    }

    /** @return array{items: list<array{job_item_id: int, service_id: int, label_snapshot: string, label_en_snapshot: ?string, unit_snapshot: ?string, quantity: string, unit_price: string, discount: string, tax: string, line_total: string}>, total: string} */
    public static function snapshot(object $job): array
    {
        $lines = DB::table('job_items')->where('tenant_id', $job->tenant_id)->where('service_job_id', $job->id)->orderBy('id')->get();
        if ($job->status === 'cancelled' || $lines->isEmpty()) {
            throw ValidationException::withMessages(['invoice' => __('sales_invoices.job_unavailable')]);
        }

        $total = BigDecimal::zero()->toScale(2);
        $items = [];
        foreach ($lines as $line) {
            $price = BigDecimal::of((string) $line->unit_price);
            $quantity = BigDecimal::of((string) $line->quantity);
            if ($price->isNegative() || ! $quantity->isPositive()
                || ! BigDecimal::of((string) $line->discount)->isZero() || ! BigDecimal::of((string) $line->tax_rate)->isZero()) {
                throw ValidationException::withMessages(['invoice' => __('sales_invoices.unsupported_line')]);
            }
            $amount = ServiceJobs::amount((string) $price, (string) $quantity);
            $options = json_decode($line->options ?? '{}', true, flags: JSON_THROW_ON_ERROR);
            $items[] = [
                'job_item_id' => $line->id, 'service_id' => $line->service_id,
                'label_snapshot' => $line->description_snapshot, 'label_en_snapshot' => $options['name_en'] ?? null,
                'unit_snapshot' => $options['unit'] ?? null,
                'quantity' => (string) $quantity->toScale(3), 'unit_price' => (string) $price->toScale(2),
                'discount' => '0.00', 'tax' => '0.00', 'line_total' => (string) $amount,
            ];
            $total = $total->plus($amount);
        }

        return ['items' => $items, 'total' => self::invoiceTotal($total)];
    }

    /**
     * What the shop lets go of when a bill is paid short and the rest is not to stay due. Nothing is let go when no
     * money came with the bill: all of it is then due.
     */
    public static function discountFor(string $total, ?string $received, ?string $rest): string
    {
        $paid = self::paidOf($total, $received);

        return $rest !== 'discount' || $paid === '0.00' ? '0.00' : (string) BigDecimal::of($total)->minus($paid)->toScale(2);
    }

    /** What of the money handed over belongs to the bill; anything above its total goes back as change. */
    private static function paidOf(string $total, ?string $received): string
    {
        if ($received === null) {
            return '0.00';
        }
        $given = Money::decimal($received);

        return BigDecimal::of($given)->isGreaterThan($total) ? $total : $given;
    }

    /**
     * @param  ?string  $expectedTotal  the total the person was shown, so that a job edited meanwhile is not billed unseen
     * @param  array{submission?: ?string, received?: ?string, rest?: ?string, method?: ?string, reference?: ?string}  $money
     *                                                                                                                         what came with the bill; nothing given, the whole bill is due
     */
    public static function post(object $workspace, User $actor, int $jobId, ?string $expectedTotal = null, array $money = []): int
    {
        return DB::transaction(function () use ($workspace, $actor, $jobId, $expectedTotal, $money): int {
            self::lockWorkspace($workspace, $actor, takingMoney: true);

            $job = ServiceJobs::query($workspace)->where('service_jobs.id', $jobId)->lockForUpdate()->firstOrFail();
            $existing = self::forJob($workspace, $jobId);
            if ($existing !== null) {
                // The same press sent twice is answered quietly. Money sent with another one must not be lost unseen.
                $paid = self::paidOf(Money::decimal((string) DB::table('invoices')->where('id', $existing)->value('subtotal')), $money['received'] ?? null);
                if ($paid !== '0.00' && ! DB::table('payments')->where('tenant_id', $workspace->tenant_id)->where('invoice_id', $existing)
                    ->where('idempotency_key', $money['submission'])->exists()) {
                    throw ValidationException::withMessages(['invoice' => __('sales_invoices.billed_meanwhile')]);
                }

                return $existing;
            }

            $snapshot = self::snapshot($job);
            if ($expectedTotal !== null && $expectedTotal !== $snapshot['total']) {
                throw ValidationException::withMessages(['invoice' => __('sales_invoices.job_changed')]);
            }

            $invoice = self::record($workspace, $actor, $job->customer_id, $jobId, $snapshot,
                discount: self::discountFor($snapshot['total'], $money['received'] ?? null, $money['rest'] ?? null));
            self::collect($workspace, $actor, $invoice, $snapshot['total'], $money);

            return $invoice;
        }, 3);
    }

    /**
     * Records the money that came with a bill just made, inside the caller's transaction, so that a bill is never made
     * without its payment.
     *
     * @param  array{submission?: ?string, received?: ?string, method?: ?string, reference?: ?string}  $money
     */
    private static function collect(object $workspace, User $actor, int $invoice, string $total, array $money): void
    {
        $paid = self::paidOf($total, $money['received'] ?? null);
        if ($paid !== '0.00') {
            InvoicePayments::receive($workspace, $actor, $invoice, [
                'amount' => $paid, 'method' => $money['method'] ?? 'cash', 'reference' => $money['reference'] ?? null,
                'idempotency_key' => $money['submission'],
            ]);
        }
    }

    /**
     * A counter sale. A line is a catalog service or one typed at the counter, which is sold by the piece. Either way
     * the price is the one on the person's screen: a listed service starts at the shop's price and can be changed for
     * this bill.
     *
     * @param  array{branch_id: int, submission: string, customer_id?: ?int, received?: ?string, rest?: ?string, method?: ?string, reference?: ?string, items: list<array{service_id?: ?int, label?: ?string, quantity: string, quoted_price: string, quoted_unit?: ?string}>}  $input
     */
    public static function postCounter(object $workspace, User $actor, array $input): int
    {
        if ((int) $input['branch_id'] !== (int) $workspace->branch_id) {
            throw ValidationException::withMessages(['branch_id' => __('counter_sales.branch_changed')]);
        }
        $lines = [];
        foreach ($input['items'] as $index => $item) {
            $quantity = BigDecimal::of($item['quantity'])->toScale(3);
            if (! $quantity->isPositive()) {
                throw ValidationException::withMessages(['items.'.$index.'.quantity' => __('counter_sales.positive_quantity')]);
            }
            $service = isset($item['service_id']) ? (int) $item['service_id'] : null;
            $lines[] = [
                'service_id' => $service, 'label' => $service === null ? $item['label'] : null,
                'quantity' => (string) $quantity, 'price' => Money::decimal($item['quoted_price']),
                'unit' => $service === null ? 'item' : $item['quoted_unit'], 'index' => $index,
            ];
        }
        $customer = isset($input['customer_id']) ? (int) $input['customer_id'] : null;

        return DB::transaction(function () use ($workspace, $actor, $input, $lines, $customer): int {
            self::lockWorkspace($workspace, $actor, takingMoney: true);
            $tenant = (int) $workspace->tenant_id;
            $prior = DB::table('invoices')->where('tenant_id', $tenant)->where('counter_key', $input['submission'])->first();
            if ($prior !== null) {
                $priorCustomer = $prior->customer_id === null ? null : (int) $prior->customer_id;
                if ((int) $prior->branch_id !== (int) $workspace->branch_id || $priorCustomer !== $customer
                    || ! self::sameCounterLines($tenant, $prior->id, $lines) || ! self::sameMoney($tenant, $prior, $input)) {
                    throw ValidationException::withMessages(['invoice' => __('counter_sales.changed_submission')]);
                }

                return (int) $prior->id;
            }

            if ($customer !== null && CustomerProfiles::query($workspace)->where('id', $customer)->whereNull('archived_at')->lockForUpdate()->first(['id']) === null) {
                throw ValidationException::withMessages(['customer_id' => __('jobs.customer_unavailable')]);
            }
            $services = ServiceJobs::catalog($workspace)->whereIn('services.id', array_filter(array_column($lines, 'service_id')))->orderBy('services.id')
                ->lockForUpdate()->get(['services.id', 'services.name_bn', 'services.name_en', 'services.unit'])->keyBy('id');
            $items = [];
            $total = BigDecimal::zero()->toScale(2);
            foreach ($lines as $line) {
                $id = $line['service_id'];
                $service = $id === null ? null : $services->get($id);
                $field = 'items.'.$line['index'].'.service_id';
                if ($id !== null && $service === null) {
                    throw ValidationException::withMessages([$field => __('jobs.service_unavailable')]);
                }
                $unit = $service === null ? $line['unit'] : $service->unit;
                if (ServiceFields::fractionNotAllowed($unit, $line['quantity'])) {
                    throw ValidationException::withMessages(['items.'.$line['index'].'.quantity' => __('jobs.whole_quantity')]);
                }
                if ($service !== null && $service->unit !== $line['unit']) {
                    throw ValidationException::withMessages([$field => __('counter_sales.quote_changed')]);
                }
                $price = $line['price'];
                $amount = ServiceJobs::amount($price, $line['quantity']);
                $total = $total->plus($amount);
                $items[] = ['service_id' => $id, 'label_snapshot' => $service === null ? $line['label'] : $service->name_bn,
                    'label_en_snapshot' => $service?->name_en, 'unit_snapshot' => $unit, 'quantity' => $line['quantity'], 'unit_price' => $price,
                    'discount' => '0.00', 'tax' => '0.00', 'line_total' => (string) $amount];
            }

            $total = self::invoiceTotal($total);
            $invoice = self::record($workspace, $actor, $customer, null, ['items' => $items, 'total' => $total], $input['submission'],
                self::discountFor($total, $input['received'] ?? null, $input['rest'] ?? null));
            self::collect($workspace, $actor, $invoice, $total, $input);

            return $invoice;
        }, 3);
    }

    /**
     * The bill of a print order (PrintBills). Its lines carry their own price, typed or saved, so a shop needs no
     * service list for it.
     *
     * @param  list<array{service_id: ?int, label: string, label_en: ?string, unit: string, quantity: string, price: string}>  $lines
     */
    public static function postPrint(object $workspace, User $actor, array $lines, ?int $customer, string $submission, ?string $received = null, ?string $rest = null): int
    {
        return DB::transaction(function () use ($workspace, $actor, $lines, $customer, $submission, $received, $rest): int {
            self::lockWorkspace($workspace, $actor, takingMoney: true);
            $items = [];
            $total = BigDecimal::zero()->toScale(2);
            foreach ($lines as $line) {
                $price = Money::decimal($line['price']);
                $quantity = (string) BigDecimal::of($line['quantity'])->toScale(3);
                $amount = ServiceJobs::amount($price, $quantity);
                $total = $total->plus($amount);
                $items[] = ['service_id' => $line['service_id'], 'label_snapshot' => $line['label'], 'label_en_snapshot' => $line['label_en'],
                    'unit_snapshot' => $line['unit'], 'quantity' => $quantity, 'unit_price' => $price,
                    'discount' => '0.00', 'tax' => '0.00', 'line_total' => (string) $amount];
            }

            $total = self::invoiceTotal($total);

            return self::record($workspace, $actor, $customer, null, ['items' => $items, 'total' => $total], $submission,
                self::discountFor($total, $received, $rest));
        }, 3);
    }

    private static function invoiceTotal(BigDecimal $total): string
    {
        if ($total->isGreaterThan('9999999999999999.99')) {
            throw ValidationException::withMessages(['invoice' => __('sales_invoices.total_limit')]);
        }

        return (string) $total;
    }

    private static function sameCounterLines(int $tenant, int $invoice, array $lines): bool
    {
        // A service is told apart by itself and a typed line by its name. The order of the lines does not matter.
        $line = fn (?int $service, ?string $label, string $quantity, string $price, ?string $unit): string => json_encode(
            [$service, $service === null ? $label : null, $quantity, $price, $unit], JSON_THROW_ON_ERROR);
        $saved = DB::table('invoice_items')->where('tenant_id', $tenant)->where('invoice_id', $invoice)
            ->get(['service_id', 'label_snapshot', 'quantity', 'unit_price', 'unit_snapshot'])
            ->map(fn (object $old): string => $line($old->service_id === null ? null : (int) $old->service_id, $old->label_snapshot,
                (string) BigDecimal::of((string) $old->quantity)->toScale(3), Money::decimal((string) $old->unit_price), $old->unit_snapshot))
            ->sort()->values()->all();
        $sent = collect($lines)->map(fn (array $new): string => $line($new['service_id'], $new['label'], $new['quantity'], $new['price'], $new['unit']))
            ->sort()->values()->all();

        return $saved === $sent;
    }

    /** Whether a counter sale sent again carries the same money as the bill it made the first time. */
    private static function sameMoney(int $tenant, object $invoice, array $input): bool
    {
        $subtotal = Money::decimal((string) $invoice->subtotal);
        $received = $input['received'] ?? null;
        $payment = DB::table('payments')->where('tenant_id', $tenant)->where('invoice_id', $invoice->id)
            ->where('idempotency_key', $input['submission'])->first(['amount', 'method', 'external_ref']);
        $paid = self::paidOf($subtotal, $received);

        return Money::decimal((string) $invoice->discount) === self::discountFor($subtotal, $received, $input['rest'] ?? null)
            && ($paid === '0.00' ? $payment === null : $payment !== null && Money::decimal((string) $payment->amount) === $paid
                && $payment->method === ($input['method'] ?? 'cash') && $payment->external_ref === ($input['reference'] ?? null));
    }

    /**
     * Each line's share of a discount on the whole bill, so that sales by service still add up to the sales. The shares
     * add up to the discount exactly.
     *
     * @param  list<array<string, mixed>>  $items
     * @return list<array<string, mixed>>
     */
    private static function shareDiscount(array $items, string $subtotal, string $discount): array
    {
        if ($discount === '0.00') {
            return $items;
        }
        $poisha = fn (string $amount): BigInteger => BigDecimal::of($amount)->toScale(2)->withPointMovedRight(2)->toBigInteger();
        $running = $shared = BigInteger::zero();
        foreach ($items as &$item) {
            $running = $running->plus($poisha($item['line_total']));
            $upTo = $running->multipliedBy($poisha($discount))->quotient($poisha($subtotal));
            $item['discount'] = (string) BigDecimal::ofUnscaledValue($upTo->minus($shared), 2);
            $shared = $upTo;
        }

        return $items;
    }

    /** @param array{items: list<array<string, mixed>>, total: string} $snapshot the lines and what they add up to */
    private static function record(object $workspace, User $actor, ?int $customer, ?int $job, array $snapshot, ?string $counterKey = null, string $discount = '0.00'): int
    {
        $tenant = (int) $workspace->tenant_id;
        $subtotal = $snapshot['total'];
        $total = (string) BigDecimal::of($subtotal)->minus($discount)->toScale(2);
        $last = DB::table('invoices')->where('tenant_id', $tenant)->orderByDesc('id')->value('invoice_no');
        $sequence = $last === null ? 1 : (int) substr($last, strlen('INV-')) + 1;
        $number = 'INV-'.str_pad((string) $sequence, 8, '0', STR_PAD_LEFT);
        $fields = [
            'tenant_id' => $tenant, 'branch_id' => $workspace->branch_id, 'customer_id' => $customer,
            'service_job_id' => $job, 'job_slot' => $job === null ? null : 1, 'invoice_no' => $number, 'state' => 'posted', 'issued_at' => now(), 'counter_key' => $counterKey,
            'subtotal' => $subtotal, 'discount' => $discount, 'tax' => '0.00', 'total' => $total, 'currency' => 'BDT',
        ];
        $invoice = DB::table('invoices')->insertGetId($fields);
        // What each unit costs to make today, kept on the line so that the profit of a past day does not move.
        $costs = DB::table('services')->where('tenant_id', $tenant)->whereIn('id', array_filter(array_column($snapshot['items'], 'service_id')))
            ->pluck('unit_cost', 'id');
        DB::table('invoice_items')->insert(array_map(
            fn (array $line): array => [...$line, 'tenant_id' => $tenant, 'invoice_id' => $invoice,
                'unit_cost_snapshot' => $line['service_id'] === null ? null : $costs->get($line['service_id'])],
            self::shareDiscount($snapshot['items'], $subtotal, $discount),
        ));
        if ($total !== '0.00') {
            SalesLedger::recordInvoice((object) ['id' => $invoice, ...$fields], $total);
        }
        AuditLog::append('invoice.posted', 'invoice', $invoice, $tenant, $actor->getKey(), [
            'branch_id' => $workspace->branch_id, 'service_job_id' => $job, 'invoice_no' => $number,
            ...($discount === '0.00' ? [] : ['discount' => $discount]),
        ]);

        return $invoice;
    }

    /**
     * Voids a wrong invoice with a reason: its sale is reversed in the ledger today and the job is free to be billed
     * again or cancelled. Money that was received must be given back first, so a void never leaves a payment behind.
     */
    public static function void(object $workspace, User $actor, int $id, string $reason): void
    {
        DB::transaction(function () use ($workspace, $actor, $id, $reason): void {
            self::lockWorkspace($workspace, $actor);
            $tenant = (int) $workspace->tenant_id;
            abort_unless(ShopExpenses::canManage($actor, $tenant), 403);
            $invoice = self::query($workspace)->where('invoices.id', $id)->lockForUpdate()->firstOrFail();
            if ($invoice->state === 'void') {
                return;
            }
            $received = InvoicePayments::addBalance(self::query($workspace)->where('invoices.id', $id)->select(['invoices.total']), $workspace)->first();
            if ($invoice->state !== 'posted' || InvoicePayments::balance($received)['received'] !== '0.00') {
                throw ValidationException::withMessages(['reason' => __('sales_invoices.void_refund_first')]);
            }

            $now = now();
            if (Money::decimal((string) $invoice->total) !== '0.00') {
                SalesLedger::reverse($invoice, 'invoice:'.$id, [
                    'entry_no' => 'JE-VOID-'.$invoice->invoice_no, 'source_type' => 'invoice_void', 'source_ref' => (string) $id,
                    'posted_at' => $now, 'idempotency_key' => 'invoice_void:'.$id,
                ], 'reason');
            }
            DB::table('invoices')->where('tenant_id', $tenant)->where('id', $id)->update([
                'state' => 'void', 'voided_at' => $now, 'voided_by' => $actor->getKey(), 'void_reason' => $reason, 'job_slot' => null,
                'version' => (int) $invoice->version + 1,
            ]);
            AuditLog::append('invoice.voided', 'invoice', $id, $tenant, $actor->getKey(), [
                'branch_id' => $workspace->branch_id, 'service_job_id' => $invoice->service_job_id, 'invoice_no' => $invoice->invoice_no,
            ]);
        }, 3);
    }

    /** @param bool $takingMoney making a bill or receiving its money, which canTakeMoney() opens to more people */
    public static function lockWorkspace(object $workspace, User $actor, bool $takingMoney = false): void
    {
        $tenant = (int) $workspace->tenant_id;
        DB::table('tenants')->where('id', $tenant)->where('status', 'active')->lockForUpdate()->firstOrFail();
        abort_unless(WorkspaceAccess::branches($actor)->where('branches.id', $workspace->branch_id)->exists(), 404);
        $term = SubscriptionAccess::effective($tenant);
        abort_unless($takingMoney ? self::canTakeMoney($actor, $tenant, $term) : self::canAccess($actor, $tenant, $term), 403);
    }
}
