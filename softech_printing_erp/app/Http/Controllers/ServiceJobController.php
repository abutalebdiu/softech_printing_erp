<?php

namespace App\Http\Controllers;

use App\CustomerProfiles;
use App\FileTransfers;
use App\Http\Requests\CreateServiceJobRequest;
use App\Http\Requests\UpdateServiceJobRequest;
use App\JobAssignments;
use App\JobBilling;
use App\JobTracking;
use App\ListQuery;
use App\Money;
use App\PrintCostAccess;
use App\PrintQuotes;
use App\SalesInvoices;
use App\ServiceJobs;
use App\ServiceSelection;
use App\ShopMenu;
use App\SubscriptionAccess;
use App\TenantRoles;
use App\WhatsAppLink;
use Brick\Math\BigDecimal;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class ServiceJobController extends Controller
{
    public function index(Request $request): Response
    {
        $workspace = $request->attributes->get('customerWorkspace');
        $customer = $this->customer($request, $workspace);
        $status = $request->query('status');
        $status = is_string($status) && array_key_exists($status, ServiceJobs::FLOW) ? $status : null;
        $term = ListQuery::term($request);
        $order = ListQuery::sort($request, ['created' => 'desc', 'due' => 'asc'], 'created');
        $billed = JobBilling::enabled($workspace);
        $unbilled = $billed && $request->query('billing') === JobBilling::UNBILLED;
        $status = $unbilled ? null : $status;
        $from = ListQuery::day($request, 'from');
        $to = ListQuery::day($request, 'to');
        $carried = array_filter(['customer' => $customer?->id, 'q' => $term, 'from' => $from, 'to' => $to, 'sort' => $request->query('sort') === null ? null : $order['sort'], 'dir' => $request->query('dir') === null ? null : $order['dir']]);
        $filters = array_filter(['status' => $status, 'billing' => $unbilled ? JobBilling::UNBILLED : null]) + $carried;
        $listing = $this->listing($workspace, $request->user()->getMorphClass())
            ->when($status, fn (Builder $query) => $query->where('service_jobs.status', $status))
            ->when($unbilled, fn (Builder $query) => JobBilling::deliveredUnbilled($query))
            ->when($customer, fn (Builder $query) => $query->where('service_jobs.customer_id', $customer->id));
        ListQuery::contains($listing, $term, ['service_jobs.job_no', 'customers.name']);
        ListQuery::between($listing, 'service_jobs.created_at', $from, $to);
        if ($order['sort'] === 'due') {
            // Jobs without a deadline always come last.
            $listing->orderByRaw('service_jobs.due_at IS NULL')->orderBy('service_jobs.due_at', $order['dir'])->orderByDesc('service_jobs.id');
        } else {
            $listing->orderBy('service_jobs.id', $order['dir']);
        }
        $jobs = $listing->paginate(25)->appends($filters);
        $billing = JobBilling::states($workspace, $jobs->getCollection()->pluck('id')->map(fn ($id): int => (int) $id)->all());
        $jobs->through(fn (object $job): array => $this->summary($job, $billing));

        return Inertia::render('JobDirectory', [
            'shop' => $this->shop($workspace),
            'jobs' => $jobs, 'query' => ['q' => $term, ...$order, ...array_filter(['from' => $from, 'to' => $to])],
            'customer' => $customer === null ? null : ['name' => $customer->name, 'url' => route('customers.edit', $customer->id)],
            'newUrl' => route('jobs.create', $customer !== null && $customer->archived_at === null ? ['customer' => $customer->id] : []),
            'allUrl' => route('jobs.index'),
            'boardUrl' => route('jobs.board'),
            'filters' => array_map(fn (string $key): array => [
                'status' => $key, 'selected' => $key === ($unbilled ? JobBilling::UNBILLED : $status ?? 'all'),
                'url' => route('jobs.index', match ($key) {
                    'all' => $carried,
                    JobBilling::UNBILLED => ['billing' => $key] + $carried,
                    default => ['status' => $key] + $carried,
                }),
            ], ['all', ...array_keys(ServiceJobs::FLOW), ...($billed ? [JobBilling::UNBILLED] : [])]),
        ]);
    }

    public function board(Request $request): Response
    {
        $workspace = $request->attributes->get('customerWorkspace');
        $listing = $this->listing($workspace, $request->user()->getMorphClass());
        $statuses = array_keys(ServiceJobs::FLOW);
        $pages = [];
        foreach ($statuses as $status) {
            $param = $status.'_page';
            $page = filter_var($request->query($param), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
            if ($page > 1) {
                $pages[$param] = $page;
            }
        }
        $lists = [];
        foreach ($statuses as $status) {
            $column = (clone $listing)->where('service_jobs.status', $status);
            // Open work is ordered by deadline, so that late work is on the first page; finished work newest first.
            if (ServiceJobs::FLOW[$status] !== []) {
                $column->orderByRaw('service_jobs.due_at IS NULL')->orderBy('service_jobs.due_at');
            }
            $lists[$status] = $column->orderByDesc('service_jobs.id')->simplePaginate(12, pageName: $status.'_page')->appends($pages);
        }
        // One look at the money for every card on the board; a cancelled job has none to collect.
        $billing = JobBilling::states($workspace, collect($lists)->except('cancelled')
            ->flatMap(fn ($list): array => $list->getCollection()->pluck('id')->all())->map(fn ($id): int => (int) $id)->all());
        $columns = array_map(fn (string $status): array => [
            'status' => $status,
            'jobs' => $lists[$status]->through(fn (object $job): array => [
                ...$this->summary($job, $billing),
                'version' => (int) $job->version,
                'next' => array_values(array_diff(ServiceJobs::FLOW[$job->status], ['cancelled']))[0] ?? null,
                'moveUrl' => route('jobs.board.status', $job->id),
            ]),
        ], $statuses);

        return Inertia::render('JobBoard', [
            'shop' => $this->shop($workspace), 'columns' => $columns,
            'newUrl' => route('jobs.create'), 'indexUrl' => route('jobs.index'),
        ]);
    }

    public function form(Request $request): Response
    {
        $workspace = $request->attributes->get('customerWorkspace');
        $customer = $this->customer($request, $workspace);
        abort_if($customer !== null && $customer->archived_at !== null, 404);

        return Inertia::render('JobCreate', [
            'shop' => $this->shop($workspace), 'branchId' => (int) $workspace->branch_id,
            'submission' => Str::uuid()->toString(),
            'customer' => $customer === null ? null : ServiceSelection::customer($customer),
            'catalog' => ServiceSelection::services($workspace, ''),
            'storeUrl' => route('jobs.store'), 'lookupUrl' => route('jobs.lookup'), 'indexUrl' => route('jobs.index'),
            'addCustomerUrl' => $this->addCustomerUrl($request),
            'firstServiceUrl' => ServiceSelection::firstServiceUrl($request, $workspace),
            'start' => $this->start($request, $workspace),
            'billing' => SalesInvoices::canTakeMoney($request->user(), $workspace->tenant_id, SubscriptionAccess::effective($workspace->tenant_id)),
        ]);
    }

    /**
     * The note a new job begins with when it is opened from a received file or a saved quote. Nothing is linked or
     * copied: the person reads the text and may change it before saving. Anything they may not see is ignored.
     *
     * @return array{kind: string, notes: string}|null
     */
    private function start(Request $request, object $workspace): ?array
    {
        $tenant = (int) $workspace->tenant_id;
        $term = SubscriptionAccess::effective($tenant);
        $file = $request->integer('file');
        if ($file > 0 && SubscriptionAccess::hasModule($term, 'M11') && TenantRoles::canUseDocumentTools($request->user(), $tenant)) {
            $name = FileTransfers::inbox($workspace)->where('files.id', $file)->value('files.original_name');

            return $name === null ? null : ['kind' => 'file', 'notes' => __('jobs.from_file', ['name' => $name])];
        }
        $quote = $request->integer('quote');
        if ($quote > 0 && SubscriptionAccess::hasModule($term, 'M23') && PrintCostAccess::canQuote($request->user(), $tenant)) {
            $record = PrintQuotes::listing($workspace)->where('quotes.id', $quote)->first();
            if ($record === null) {
                return null;
            }
            $job = json_decode($record->totals_snapshot, true, flags: JSON_THROW_ON_ERROR)['input'];

            return ['kind' => 'quote', 'notes' => __('jobs.from_quote', [
                'number' => $record->quote_no, 'total' => Money::decimal((string) $record->total), 'size' => $job['size'],
                'gsm' => $job['gsm'], 'pages' => $job['pages'], 'copies' => $job['copies'],
            ])];
        }

        return null;
    }

    public function edit(Request $request, int $job): Response|RedirectResponse
    {
        $workspace = $request->attributes->get('customerWorkspace');
        $record = ServiceJobs::query($workspace)->where('service_jobs.id', $job)->firstOrFail();
        if (! ServiceJobs::editable($workspace, $record)) {
            return to_route('jobs.show', $job)->withErrors(['status' => __('jobs.not_editable')]);
        }
        $customer = $record->customer_id === null ? null
            : CustomerProfiles::query($workspace)->where('id', $record->customer_id)->firstOrFail(['id', 'name', 'phone']);
        $lines = DB::table('job_items')->leftJoin('services', function (JoinClause $join): void {
            $join->on('services.tenant_id', '=', 'job_items.tenant_id')->on('services.id', '=', 'job_items.service_id');
        })->where('job_items.tenant_id', $workspace->tenant_id)->where('job_items.service_job_id', $job)->orderBy('job_items.id')
            ->get(['job_items.*', 'services.code']);

        return Inertia::render('JobCreate', [
            'shop' => $this->shop($workspace), 'branchId' => (int) $workspace->branch_id,
            'submission' => Str::uuid()->toString(),
            'customer' => $customer === null ? null : ServiceSelection::customer($customer),
            'catalog' => ServiceSelection::services($workspace, ''),
            'storeUrl' => route('jobs.update', $job), 'lookupUrl' => route('jobs.lookup'), 'indexUrl' => route('jobs.index'),
            'addCustomerUrl' => $this->addCustomerUrl($request),
            'firstServiceUrl' => null, 'billing' => false,
            'job' => [
                'number' => $record->job_no, 'url' => route('jobs.show', $job), 'version' => (int) $record->version,
                'priority' => $record->priority, 'notes' => $record->notes ?? '',
                'due_at' => $record->due_at === null ? '' : Carbon::parse($record->due_at, 'UTC')->setTimezone('Asia/Dhaka')->format('Y-m-d\TH:i'),
                // The price on each line is the one agreed for this job, not today's.
                'lines' => $lines->map(function (object $line): array {
                    $options = json_decode($line->options ?? '{}', true, flags: JSON_THROW_ON_ERROR);

                    return [
                        'service' => [
                            'id' => (int) $line->service_id, 'code' => $line->code ?? '', 'name_bn' => $line->description_snapshot,
                            'name_en' => $options['name_en'] ?? null, 'unit' => $options['unit'] ?? '', 'price' => Money::decimal((string) $line->unit_price),
                        ],
                        'quantity' => (string) BigDecimal::of((string) $line->quantity)->strippedOfTrailingZeros(),
                    ];
                })->all(),
            ],
        ]);
    }

    public function update(UpdateServiceJobRequest $request, int $job): RedirectResponse
    {
        ServiceJobs::update($request->attributes->get('customerWorkspace'), $request->user()->getKey(), $job, $request->validated());

        return to_route('jobs.show', $job)->with('status', __('jobs.updated'));
    }

    public function lookup(Request $request): JsonResponse
    {
        $workspace = $request->attributes->get('customerWorkspace');
        $input = $request->validate(['type' => ['required', 'in:customer,service'], 'term' => ['nullable', 'string', 'max:160']]);
        $term = $input['term'] ?? '';

        return response()->json($input['type'] === 'service'
            ? ServiceSelection::services($workspace, $term)
            : ServiceSelection::customers($workspace, $term));
    }

    public function store(CreateServiceJobRequest $request): RedirectResponse
    {
        $workspace = $request->attributes->get('customerWorkspace');
        $input = $request->validated();
        if (($input['received'] ?? null) === null) {
            $id = ServiceJobs::create($workspace, $request->user()->getKey(), $input);

            return to_route('jobs.show', $id)->with('status', __('jobs.created'));
        }
        // The job, its bill and its money are one press: if the money cannot be recorded, nothing is saved.
        $invoice = DB::transaction(function () use ($workspace, $request, $input): int {
            $id = ServiceJobs::create($workspace, $request->user()->getKey(), $input);

            return SalesInvoices::post($workspace, $request->user(), $id, $input['expected_total'] ?? null, $input);
        }, 3);

        return to_route('invoices.show', $invoice)->with('status', __('jobs.created_billed'));
    }

    public function show(Request $request, int $job): Response
    {
        $workspace = $request->attributes->get('customerWorkspace');
        $record = $this->listing($workspace, $request->user()->getMorphClass())->addSelect('service_jobs.customer_id')
            ->where('service_jobs.id', $job)->firstOrFail();
        $rows = DB::table('job_items')->where('tenant_id', $workspace->tenant_id)->where('service_job_id', $job)->orderBy('id')->get();
        $subtotal = BigDecimal::zero()->toScale(2);
        $items = [];
        foreach ($rows as $row) {
            $line = ServiceJobs::amount((string) $row->unit_price, (string) $row->quantity);
            $subtotal = $subtotal->plus($line);
            $options = json_decode($row->options ?? '{}', true, flags: JSON_THROW_ON_ERROR);
            $items[] = [
                'id' => (int) $row->id, 'name_bn' => $row->description_snapshot, 'name_en' => $options['name_en'] ?? null,
                'unit' => $options['unit'] ?? null, 'price' => Money::decimal((string) $row->unit_price),
                'quantity' => (string) $row->quantity, 'total' => (string) $line,
            ];
        }
        $history = DB::table('job_status_logs')->leftJoin('users', 'users.id', '=', 'job_status_logs.actor_user_id')
            ->where('job_status_logs.tenant_id', $workspace->tenant_id)->where('job_status_logs.service_job_id', $job)
            ->orderByDesc('job_status_logs.id')->get(['job_status_logs.*', 'users.name as actor'])
            ->map(fn (object $event): array => [
                'id' => (int) $event->id, 'from' => $event->from_status, 'to' => $event->to_status,
                'actor' => $event->actor, 'note' => $event->note, 'date' => $this->date($event->created_at),
                'changes' => $event->changes === null ? null : $this->changes(json_decode($event->changes, true, flags: JSON_THROW_ON_ERROR)),
            ]);
        $allowed = ServiceJobs::FLOW[$record->status];
        $canManage = $allowed !== [] && ServiceJobs::canManage($request->user(), $workspace->tenant_id);
        $invoice = SalesInvoices::forJob($workspace, $job);
        $editable = $allowed !== [] && $invoice === null;
        $billedOpen = $allowed !== [] && $invoice !== null;
        if (! $canManage || $invoice !== null) {
            $allowed = array_values(array_diff($allowed, ['cancelled']));
        }
        $canBill = $record->status !== 'cancelled' && $items !== []
            && SalesInvoices::canTakeMoney($request->user(), $workspace->tenant_id, SubscriptionAccess::effective($workspace->tenant_id));

        $billing = $record->status === 'cancelled' ? [] : JobBilling::states($workspace, [$job]);

        return Inertia::render('JobDetails', [
            'shop' => $this->shop($workspace), 'job' => $this->summary($record, $billing), 'notes' => $record->notes,
            'whatsappUrl' => $record->status === 'ready'
                ? WhatsAppLink::jobReady($workspace, $request->user(), $record->customer_id === null ? null : (int) $record->customer_id,
                    $record->job_no, $billing[$job] ?? null)
                : null,
            'items' => $items, 'subtotal' => (string) $subtotal, 'history' => $history,
            'version' => (int) $record->version, 'allowed' => $allowed, 'billedOpen' => $billedOpen,
            'editUrl' => $editable ? route('jobs.edit', $job) : null,
            'statusUrl' => route('jobs.status', $job), 'indexUrl' => route('jobs.index'),
            'tracking' => [
                'url' => route('jobs.tracking.store', $job),
                // The new link, for the one page view that follows making it.
                'issued' => $request->session()->get('tracking.job') === $job ? $request->session()->get('tracking.link') : null,
                ...JobTracking::state($workspace, $job),
            ],
            'invoice' => $canBill ? [
                'url' => $invoice === null ? route('invoices.preview', $job) : route('invoices.show', $invoice),
                'posted' => $invoice !== null,
            ] : null,
            'assignment' => $canManage ? [
                'url' => route('jobs.assignment', $job), 'lookupUrl' => route('jobs.assignees', $job),
                'options' => $this->workers($workspace, $request->user()->getMorphClass(), ''),
            ] : null,
        ]);
    }

    public function status(Request $request, int $job): RedirectResponse
    {
        $board = $request->routeIs('jobs.board.status');
        $destination = $board ? route('jobs.board') : route('jobs.show', $job);
        try {
            $input = $request->validate([
                'status' => ['required', Rule::in(array_keys(ServiceJobs::FLOW))], 'version' => ['required', 'integer', 'min:1'],
                'note' => ['nullable', 'string', 'max:255'], 'confirm_unpaid' => ['nullable', 'boolean'],
            ]);
            ServiceJobs::transition($request->attributes->get('customerWorkspace'), $request->user(), $job,
                $input['status'], (int) $input['version'], $input['note'] ?? null, (bool) ($input['confirm_unpaid'] ?? false));
        } catch (ValidationException $error) {
            throw $error->redirectTo($destination);
        }

        return redirect($destination)->with('status', __('jobs.status_saved'));
    }

    public function assignees(Request $request, int $job): JsonResponse
    {
        $workspace = $request->attributes->get('customerWorkspace');
        abort_unless(ServiceJobs::canManage($request->user(), $workspace->tenant_id), 403);
        ServiceJobs::query($workspace)->where('service_jobs.id', $job)->firstOrFail(['service_jobs.id']);
        $input = $request->validate(['term' => ['nullable', 'string', 'max:160']]);

        return response()->json($this->workers($workspace, $request->user()->getMorphClass(), $input['term'] ?? ''));
    }

    public function assignment(Request $request, int $job): RedirectResponse
    {
        $workspace = $request->attributes->get('customerWorkspace');
        $destination = route('jobs.show', $job);
        try {
            $input = $request->validate([
                'member_id' => ['present', 'nullable', 'integer', 'min:1'], 'version' => ['required', 'integer', 'min:1'],
            ]);
            JobAssignments::change($workspace, $request->user(), $job, isset($input['member_id']) ? (int) $input['member_id'] : null, (int) $input['version']);
        } catch (ValidationException $error) {
            throw $error->redirectTo($destination);
        }

        return redirect($destination)->with('status', __('jobs.assignment_saved'));
    }

    public function share(Request $request, int $job): RedirectResponse
    {
        $destination = route('jobs.show', $job);
        try {
            $token = JobTracking::issue($request->attributes->get('customerWorkspace'), $request->user()->getKey(), $job);
        } catch (ValidationException $error) {
            throw $error->redirectTo($destination);
        }

        return redirect($destination)->with('tracking.job', $job)->with('tracking.link', route('track.show', $token))
            ->with('status', __('jobs.tracking_created'));
    }

    public function unshare(Request $request, int $job): RedirectResponse
    {
        JobTracking::revoke($request->attributes->get('customerWorkspace'), $request->user()->getKey(), $job);

        return to_route('jobs.show', $job)->with('status', __('jobs.tracking_revoked'));
    }

    private function listing(object $workspace, string $modelType): Builder
    {
        return ServiceJobs::query($workspace)
            ->leftJoin('customers', function (JoinClause $join): void {
                $join->on('customers.id', '=', 'service_jobs.customer_id')->on('customers.tenant_id', '=', 'service_jobs.tenant_id');
            })->leftJoin('memberships as job_member', function (JoinClause $join): void {
                $join->on('job_member.id', '=', 'service_jobs.assigned_membership_id')->on('job_member.tenant_id', '=', 'service_jobs.tenant_id');
            })->leftJoin('users as job_worker', 'job_worker.id', '=', 'job_member.user_id')
            ->select(['service_jobs.id', 'service_jobs.job_no', 'service_jobs.status', 'service_jobs.priority',
                'service_jobs.due_at', 'service_jobs.created_at', 'service_jobs.notes', 'service_jobs.version',
                'service_jobs.assigned_membership_id', 'customers.name as customer_name', 'job_worker.name as worker_name'])
            ->selectSub(JobAssignments::eligible($workspace, $modelType)->whereColumn('memberships.id', 'service_jobs.assigned_membership_id')
                ->selectRaw('1')->limit(1), 'worker_available');
    }

    private function workers(object $workspace, string $modelType, string $term): array
    {
        $query = JobAssignments::eligible($workspace, $modelType)->orderBy('users.name')->orderBy('memberships.id');
        if ($term !== '') {
            $pattern = strtr($term, ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
            $query->whereRaw("users.name LIKE ? ESCAPE '!'", [$pattern]);
        }
        $rows = $query->limit(26)->get(['memberships.id', 'users.name']);

        return [
            'entries' => $rows->take(25)->map(fn (object $worker): array => ['id' => (int) $worker->id, 'name' => $worker->name])->values(),
            'hasMore' => $rows->count() > 25,
        ];
    }

    /** Where a customer can be added without leaving the page; null for someone who may not open the customer list. */
    private function addCustomerUrl(Request $request): ?string
    {
        return ShopMenu::access($request, $request->user())['urls']['customers'] === null ? null : route('customers.quick');
    }

    private function customer(Request $request, object $workspace): ?object
    {
        if (! $request->has('customer')) {
            return null;
        }
        $id = filter_var($request->query('customer'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        abort_if($id === false, 404);

        return CustomerProfiles::query($workspace)->where('id', $id)->firstOrFail(['id', 'name', 'phone', 'archived_at']);
    }

    /** @param array<int, array{state: string, amount: string}> $billing */
    private function summary(object $job, array $billing = []): array
    {
        return [
            'payment' => $billing[(int) $job->id] ?? null,
            'id' => (int) $job->id, 'number' => $job->job_no, 'customer' => $job->customer_name, 'status' => $job->status,
            'priority' => $job->priority, 'due' => $this->date($job->due_at), 'created' => $this->date($job->created_at),
            'overdue' => $job->due_at !== null && ! in_array($job->status, ['delivered', 'cancelled'], true) && Carbon::parse($job->due_at, 'UTC')->isPast(),
            'url' => route('jobs.show', $job->id),
            'assignee' => $job->assigned_membership_id === null ? null : [
                'id' => (int) $job->assigned_membership_id, 'name' => $job->worker_name, 'eligible' => (bool) $job->worker_available,
            ],
        ];
    }

    /**
     * A change in a job's history, ready to show: the saved record, with the deadline as a time the page can format.
     *
     * @param  array<string, mixed>  $changes
     * @return array<string, mixed>
     */
    private function changes(array $changes): array
    {
        if (isset($changes['due_at'])) {
            $changes['due'] = ['from' => $this->date($changes['due_at']['from']), 'to' => $this->date($changes['due_at']['to'])];
            unset($changes['due_at']);
        }

        return $changes;
    }

    private function date(?string $value): ?string
    {
        return $value === null ? null : Carbon::parse($value, 'UTC')->toIso8601String();
    }

    private function shop(object $workspace): array
    {
        return ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en, 'branch_bn' => $workspace->branch_bn, 'branch_en' => $workspace->branch_en];
    }
}
