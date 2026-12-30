<?php

namespace App\Http\Controllers;

use App\Http\Requests\PostCounterSaleRequest;
use App\Http\Requests\PostJobInvoiceRequest;
use App\Http\Requests\ReceiveInvoicePaymentRequest;
use App\Http\Requests\RefundInvoicePaymentRequest;
use App\Http\Requests\ReversalReasonRequest;
use App\InvoicePayments;
use App\JobBilling;
use App\ListQuery;
use App\Money;
use App\PrintOrders;
use App\SalesInvoices;
use App\ServiceJobs;
use App\ServiceSelection;
use App\ShopExpenses;
use App\ShopMenu;
use App\ShopSettings;
use App\WhatsAppLink;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class SalesInvoiceController extends Controller
{
    public function counter(Request $request): Response
    {
        $workspace = $request->attributes->get('salesWorkspace');

        return Inertia::render('CounterSale', [
            'shop' => $this->shop($workspace), 'branchId' => (int) $workspace->branch_id, 'submission' => Str::uuid()->toString(),
            'catalog' => ServiceSelection::services($workspace, ''), 'lookupUrl' => route('invoices.counter.lookup'),
            'postUrl' => route('invoices.counter.post'), 'invoicesUrl' => route('invoices.index'),
            'firstServiceUrl' => ServiceSelection::firstServiceUrl($request, $workspace),
            // A cashier may take money without being allowed into the customer list.
            'addCustomerUrl' => ShopMenu::access($request, $request->user())['urls']['customers'] === null ? null : route('customers.quick'),
        ]);
    }

    public function counterLookup(Request $request): JsonResponse
    {
        $workspace = $request->attributes->get('salesWorkspace');
        $input = $request->validate(['type' => ['required', 'in:customer,service'], 'term' => ['required_if:type,customer', 'nullable', 'string', 'max:160']]);
        $term = $input['term'] ?? '';

        return response()->json($input['type'] === 'service'
            ? ServiceSelection::services($workspace, $term)
            : ServiceSelection::customers($workspace, $term, maskPhones: true));
    }

    public function postCounter(PostCounterSaleRequest $request): RedirectResponse
    {
        try {
            $invoice = SalesInvoices::postCounter($request->attributes->get('salesWorkspace'), $request->user(), $request->validated());
        } catch (ValidationException $error) {
            return to_route('invoices.counter')->withErrors($error->errors());
        }

        return to_route('invoices.show', $invoice)->with('status', __('sales_invoices.posted'));
    }

    public function index(Request $request): Response
    {
        $workspace = $request->attributes->get('salesWorkspace');
        $onlyDue = $request->boolean('due');
        $term = ListQuery::term($request);
        $order = ListQuery::sort($request, ['issued' => 'desc', 'total' => 'desc'], 'issued');
        $from = ListQuery::day($request, 'from');
        $to = ListQuery::day($request, 'to');
        $listing = ListQuery::contains($this->withCustomer(SalesInvoices::query($workspace), 'invoices')
            ->select(['invoices.id', 'invoices.invoice_no', 'invoices.issued_at', 'invoices.total', 'invoices.state', 'customers.name as customer']), $term, ['invoices.invoice_no', 'customers.name']);
        ListQuery::between($listing, 'invoices.issued_at', $from, $to);
        $rows = InvoicePayments::addBalance($listing, $workspace, $onlyDue)
            ->when($order['sort'] === 'total', fn (Builder $query) => $query->orderByRaw(InvoicePayments::minorUnits('invoices.total').' '.$order['dir'])->orderByDesc('invoices.id'),
                fn (Builder $query) => $query->orderBy('invoices.issued_at', $order['dir'])->orderBy('invoices.id', $order['dir']))
            ->paginate(25)->appends(['due' => $onlyDue ? '1' : null, 'from' => $from, 'to' => $to, ...ListQuery::carried($request, $term, $order)])
            ->through(fn (object $row): array => [
                'id' => (int) $row->id, 'number' => $row->invoice_no, 'customer' => $row->customer,
                'total' => Money::decimal((string) $row->total), 'due' => $row->state === 'void' ? null : InvoicePayments::balance($row)['due'],
                'issuedAt' => $this->issuedAt($row->issued_at), 'void' => $row->state === 'void', 'url' => route('invoices.show', $row->id),
            ]);

        return Inertia::render('SalesInvoiceList', [
            ...$this->navigation($workspace, $this->readOnly($request)), 'isJobs' => false, 'onlyDue' => $onlyDue, 'records' => $rows, 'query' => ['q' => $term, ...$order, ...array_filter(['from' => $from, 'to' => $to])],
            'exportUrl' => ShopExpenses::canManage($request->user(), $workspace->tenant_id) ? route('exports.invoices') : null,
            'excelUrl' => ShopExpenses::canManage($request->user(), $workspace->tenant_id) ? route('exports.invoices.xlsx') : null,
        ]);
    }

    public function jobs(Request $request): Response
    {
        $workspace = $request->attributes->get('salesWorkspace');
        $term = ListQuery::term($request);
        $rows = ListQuery::contains($this->withCustomer(ServiceJobs::query($workspace), 'service_jobs'), $term, ['service_jobs.job_no', 'customers.name'])
            ->where('service_jobs.status', '!=', 'cancelled')
            ->whereExists(fn (Builder $query) => $query->selectRaw('1')->from('job_items')
                ->whereColumn('job_items.tenant_id', 'service_jobs.tenant_id')->whereColumn('job_items.service_job_id', 'service_jobs.id'))
            ->whereNotExists(fn (Builder $query) => $query->selectRaw('1')->from('invoices')->where('invoices.state', 'posted')
                ->whereColumn('invoices.tenant_id', 'service_jobs.tenant_id')->whereColumn('invoices.service_job_id', 'service_jobs.id'))
            // Work the customer has, or may come for, comes first; it is the most urgent to bill.
            ->orderByRaw("CASE service_jobs.status WHEN 'delivered' THEN 0 WHEN 'ready' THEN 1 WHEN 'processing' THEN 2 ELSE 3 END")
            ->orderByDesc('service_jobs.id')->paginate(25, ['service_jobs.id', 'service_jobs.job_no', 'service_jobs.status', 'customers.name as customer'])
            ->appends(array_filter(['q' => $term]));
        $amounts = JobBilling::states($workspace, $rows->getCollection()->pluck('id')->map(fn ($id): int => (int) $id)->all());
        $rows->through(fn (object $row): array => [
            'id' => (int) $row->id, 'number' => $row->job_no, 'customer' => $row->customer, 'status' => $row->status,
            'total' => $amounts[(int) $row->id]['amount'] ?? '0.00', 'due' => null, 'issuedAt' => null, 'url' => route('invoices.preview', $row->id),
        ]);

        return Inertia::render('SalesInvoiceList', [
            ...$this->navigation($workspace), 'isJobs' => true, 'onlyDue' => false, 'records' => $rows, 'query' => ['q' => $term, 'sort' => 'created', 'dir' => 'desc'],
            'exportUrl' => null, 'excelUrl' => null,
        ]);
    }

    public function preview(Request $request, int $job): Response|RedirectResponse
    {
        $workspace = $request->attributes->get('salesWorkspace');
        $source = $this->withCustomer(ServiceJobs::query($workspace), 'service_jobs')
            ->where('service_jobs.id', $job)->firstOrFail(['service_jobs.*', 'customers.name as customer']);
        $invoice = SalesInvoices::forJob($workspace, $job);
        if ($invoice !== null) {
            return to_route('invoices.show', $invoice);
        }
        try {
            $snapshot = SalesInvoices::snapshot($source);
        } catch (ValidationException $error) {
            return to_route('invoices.jobs')->withErrors($error->errors());
        }

        return Inertia::render('SalesInvoiceDetails', [
            'shop' => $this->shop($workspace), 'number' => null, 'issuedAt' => null, 'jobNumber' => $source->job_no,
            'customer' => $source->customer, 'items' => array_map(fn (array $line): array => $this->item((object) $line), $snapshot['items']),
            'total' => $snapshot['total'], 'discount' => '0.00', 'postUrl' => route('invoices.post', $job), 'submission' => Str::uuid()->toString(),
            'backUrl' => route('invoices.jobs'), 'payment' => null,
            'counterUrl' => null, 'letterhead' => null, 'voided' => null, 'voidUrl' => null, 'whatsappUrl' => null,
        ]);
    }

    public function post(PostJobInvoiceRequest $request, int $job): RedirectResponse
    {
        try {
            $input = $request->validated();
            $invoice = SalesInvoices::post($request->attributes->get('salesWorkspace'), $request->user(), $job, $input['expected_total'] ?? null, $input);
        } catch (ValidationException $error) {
            return to_route('invoices.preview', $job)->withErrors($error->errors());
        }

        return to_route('invoices.show', $invoice)->with('status', __('sales_invoices.posted'));
    }

    public function show(Request $request, int $invoice): Response
    {
        $workspace = $request->attributes->get('salesWorkspace');
        $listing = $this->withCustomer(SalesInvoices::query($workspace), 'invoices')
            ->leftJoin('service_jobs', function (JoinClause $join): void {
                $join->on('service_jobs.tenant_id', '=', 'invoices.tenant_id')->on('service_jobs.branch_id', '=', 'invoices.branch_id')
                    ->on('service_jobs.id', '=', 'invoices.service_job_id');
            })->where('invoices.id', $invoice)->select(['invoices.*', 'customers.name as customer', 'service_jobs.job_no']);
        $record = InvoicePayments::addBalance($listing, $workspace)->firstOrFail();
        $items = DB::table('invoice_items')->where('tenant_id', $workspace->tenant_id)->where('invoice_id', $invoice)
            ->orderBy('id')->get()->map(fn (object $line): array => $this->item($line));
        $voided = $record->state === 'void';
        // The token of the print order this bills, so the paper can be matched to it.
        $token = PrintOrders::query($workspace)->where('queue_tokens.invoice_id', $invoice)->first(['queue_tokens.token_no', 'queue_tokens.service_date']);
        // Nothing is owed on a voided invoice.
        $balance = [...InvoicePayments::balance($record), ...($voided ? ['due' => '0.00'] : [])];
        // Nothing can be recorded on a page that is open only for reading.
        $readOnly = $this->readOnly($request);
        $posted = ! $readOnly && $record->state === 'posted' && $record->currency === 'BDT';
        $receivable = $posted && $balance['due'] !== '0.00' && ! str_starts_with($balance['due'], '-');
        $canRefund = $posted && ShopExpenses::canManage($request->user(), $workspace->tenant_id);
        $history = InvoicePayments::withRefundTotals(InvoicePayments::transactions($workspace))->where('invoice_id', $invoice)
            ->orderByDesc('paid_at')->orderByDesc('id')
            ->simplePaginate(25)->through(fn (object $row): array => [
                'number' => InvoicePayments::number($row->id, $row->direction), 'method' => $row->method, 'reference' => $row->external_ref,
                'amount' => Money::decimal((string) $row->amount), 'paidAt' => $this->issuedAt($row->paid_at),
                'direction' => $row->direction,
                'receiptNumber' => $row->direction === 'refund' ? InvoicePayments::number($row->reversal_of_id) : null,
                'refundUrl' => $canRefund && $row->direction === 'receipt' && InvoicePayments::refundableAmount($row) !== '0.00'
                    ? route('invoices.refund.form', [$invoice, $row->id]) : null,
            ]);

        return Inertia::render('SalesInvoiceDetails', [
            'shop' => $this->shop($workspace), 'number' => $record->invoice_no, 'issuedAt' => $this->issuedAt($record->issued_at),
            'jobNumber' => $record->job_no, 'customer' => $record->customer, 'items' => $items,
            'token' => $token === null ? null : ['number' => (int) $token->token_no, 'date' => $token->service_date],
            'total' => Money::decimal((string) $record->total), 'discount' => Money::decimal((string) $record->discount),
            'postUrl' => null, 'submission' => null, 'backUrl' => route('invoices.index'),
            'counterUrl' => $record->counter_key !== null && ! $readOnly ? route('invoices.counter') : null,
            'letterhead' => $record->state === 'posted' ? ShopSettings::letterhead($workspace) : null,
            'voided' => $voided ? ['at' => $this->issuedAt($record->voided_at), 'reason' => $record->void_reason] : null,
            'voidUrl' => $canRefund ? route('invoices.void.form', $invoice) : null,
            'whatsappUrl' => $record->state === 'posted' && $record->currency === 'BDT'
                ? WhatsAppLink::bill($workspace, $request->user(), $record->customer_id === null ? null : (int) $record->customer_id,
                    $record->invoice_no, Money::decimal((string) $record->total), $balance)
                : null,
            'payment' => [
                ...$balance, 'history' => $history, 'postUrl' => $receivable ? route('invoices.receive', $invoice) : null,
                'submission' => $receivable ? Str::uuid()->toString() : null,
            ],
        ]);
    }

    public function receive(ReceiveInvoicePaymentRequest $request, int $invoice): RedirectResponse
    {
        try {
            $receipt = InvoicePayments::receive($request->attributes->get('salesWorkspace'), $request->user(), $invoice, $request->validated());
        } catch (ValidationException $error) {
            return to_route('invoices.show', $invoice)->withErrors($error->errors());
        }

        return to_route('invoices.show', $invoice)->with('status', __('invoice_payments.recorded', ['number' => InvoicePayments::number($receipt)]));
    }

    public function refundForm(Request $request, int $invoice, int $receipt): Response
    {
        $workspace = $request->attributes->get('salesWorkspace');
        abort_unless(ShopExpenses::canManage($request->user(), $workspace->tenant_id), 403);
        $record = SalesInvoices::query($workspace)->where('invoices.id', $invoice)->where('state', 'posted')->where('currency', 'BDT')->firstOrFail();
        $original = InvoicePayments::originalReceipt($workspace, $invoice, $receipt)->firstOrFail();

        return Inertia::render('InvoiceRefund', [
            'shop' => $this->shop($workspace), 'invoiceNumber' => $record->invoice_no, 'receiptNumber' => InvoicePayments::number($receipt),
            'method' => $original->method, 'available' => InvoicePayments::refundableAmount($original), 'submission' => Str::uuid()->toString(),
            'backUrl' => route('invoices.show', $invoice), 'postUrl' => route('invoices.refund.post', [$invoice, $receipt]),
        ]);
    }

    public function refund(RefundInvoicePaymentRequest $request, int $invoice, int $receipt): RedirectResponse
    {
        try {
            $refund = InvoicePayments::refund($request->attributes->get('salesWorkspace'), $request->user(), $invoice, $receipt, $request->validated());
        } catch (ValidationException $error) {
            return to_route('invoices.refund.form', [$invoice, $receipt])->withErrors($error->errors());
        }

        return to_route('invoices.show', $invoice)->with('status', __('invoice_payments.refund_recorded', ['number' => InvoicePayments::number($refund, 'refund')]));
    }

    public function voidForm(Request $request, int $invoice): Response|RedirectResponse
    {
        $workspace = $request->attributes->get('salesWorkspace');
        abort_unless(ShopExpenses::canManage($request->user(), $workspace->tenant_id), 403);
        $listing = SalesInvoices::query($workspace)->where('invoices.id', $invoice)
            ->select(['invoices.invoice_no', 'invoices.state', 'invoices.total', 'invoices.service_job_id']);
        $record = InvoicePayments::addBalance($listing, $workspace)->firstOrFail();
        if ($record->state !== 'posted') {
            return to_route('invoices.show', $invoice);
        }

        return Inertia::render('InvoiceVoid', [
            'shop' => $this->shop($workspace), 'invoiceNumber' => $record->invoice_no, 'total' => Money::decimal((string) $record->total),
            'received' => InvoicePayments::balance($record)['received'], 'forJob' => $record->service_job_id !== null,
            'backUrl' => route('invoices.show', $invoice), 'postUrl' => route('invoices.void.post', $invoice),
        ]);
    }

    public function void(ReversalReasonRequest $request, int $invoice): RedirectResponse
    {
        $workspace = $request->attributes->get('salesWorkspace');
        try {
            SalesInvoices::void($workspace, $request->user(), $invoice, $request->validated('reason'));
        } catch (ValidationException $error) {
            return to_route('invoices.void.form', $invoice)->withErrors($error->errors());
        }
        $number = SalesInvoices::query($workspace)->where('invoices.id', $invoice)->value('invoice_no');

        return to_route('invoices.show', $invoice)->with('status', __('sales_invoices.voided', ['number' => $number]));
    }

    private function withCustomer(Builder $query, string $table): Builder
    {
        return $query->leftJoin('customers', function (JoinClause $join) use ($table): void {
            $join->on('customers.tenant_id', '=', $table.'.tenant_id')->on('customers.id', '=', $table.'.customer_id');
        });
    }

    private function readOnly(Request $request): bool
    {
        return (bool) $request->attributes->get('salesReadOnly', false);
    }

    private function navigation(object $workspace, bool $readOnly = false): array
    {
        return ['shop' => $this->shop($workspace), 'indexUrl' => route('invoices.index'), 'jobsUrl' => $readOnly ? null : route('invoices.jobs'),
            'dueUrl' => route('invoices.index', ['due' => '1']), 'counterUrl' => $readOnly ? null : route('invoices.counter')];
    }

    private function shop(object $workspace): array
    {
        return ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en, 'branch_bn' => $workspace->branch_bn, 'branch_en' => $workspace->branch_en];
    }

    private function item(object $line): array
    {
        return ['name_bn' => $line->label_snapshot, 'name_en' => $line->label_en_snapshot, 'unit' => $line->unit_snapshot, 'quantity' => (string) $line->quantity,
            'price' => Money::decimal((string) $line->unit_price), 'total' => Money::decimal((string) $line->line_total)];
    }

    private function issuedAt(string $value): string
    {
        return Carbon::parse($value, 'UTC')->toIso8601String();
    }
}
