<?php

namespace App\Http\Controllers;

use App\FileTransfers;
use App\Models\User;
use App\Money;
use App\PrintAgents;
use App\PrintBills;
use App\PrintOrders;
use App\ServiceJobs;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\Paginator;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

/** The staff's screen for print orders: the list, one order opened for printing, and how far each has got. */
class PrintOrderController extends Controller
{
    /** The tabs of the list and the states each one shows. */
    private const TABS = [
        'open' => ['new', 'printing', 'ready'],
        'new' => ['new'],
        'ready' => ['ready'],
        // Printed and not fully paid for, of any day; only where the shop keeps bills (PrintBills).
        'due' => [],
        // Handed over, or closed because the customer did not come.
        'done' => ['done', 'unclaimed'],
    ];

    public function index(Request $request): Response
    {
        $workspace = PrintOrders::workspace($request);
        $billing = PrintBills::canBill($request->user(), $workspace->tenant_id);
        $tab = $this->tab($request);
        if ($tab === 'due' && ! $billing) {
            $tab = 'open';
        }
        $selected = max(0, $request->integer('order'));
        // One query for the numbers on the tabs and for the newest order, which the page makes a sound for.
        $states = PrintOrders::recent($workspace)->groupBy('state')
            ->selectRaw('state, count(*) as total, max(id) as newest')->get()->keyBy('state');

        return Inertia::render('PrintOrders', [
            'studioUrl' => route('transfer.studio'),
            'tab' => $tab,
            'tabs' => fn () => collect(self::TABS)->when(! $billing, fn (Collection $tabs): Collection => $tabs->forget('due'))
                ->map(fn (array $shown, string $key): array => [
                    'key' => $key,
                    'count' => $key === 'due' ? PrintBills::unpaid($workspace)->count()
                        : (int) collect($shown)->sum(fn (string $state): int => (int) ($states[$state]->total ?? 0)),
                    'url' => route('orders.index', ['tab' => $key]),
                ])->values(),
            'newest' => (int) ($states['new']->newest ?? 0),
            'orders' => fn () => $this->withMoney($workspace, $billing, ($tab === 'due' ? PrintBills::unpaid($workspace)
                : PrintOrders::recent($workspace)->whereIn('queue_tokens.state', self::TABS[$tab]))
                ->join('upload_counters', function (JoinClause $join): void {
                    $join->on('upload_counters.id', '=', 'queue_tokens.upload_counter_id')
                        ->on('upload_counters.tenant_id', '=', 'queue_tokens.tenant_id');
                })
                ->orderByDesc('queue_tokens.id')
                ->select(['queue_tokens.id', 'queue_tokens.token_no', 'queue_tokens.customer_name', 'queue_tokens.customer_mobile', 'queue_tokens.state', 'queue_tokens.auto', 'queue_tokens.created_at', 'upload_counters.name as counter_name'])
                ->selectSub(DB::table('print_jobs')->selectRaw('count(*)')
                    ->whereColumn('print_jobs.tenant_id', 'queue_tokens.tenant_id')
                    ->whereColumn('print_jobs.queue_token_id', 'queue_tokens.id'), 'files')
                // Files a connected PC could not print, which wait for a person.
                ->selectSub(DB::table('print_jobs')->selectRaw('count(*)')
                    ->whereColumn('print_jobs.tenant_id', 'queue_tokens.tenant_id')
                    ->whereColumn('print_jobs.queue_token_id', 'queue_tokens.id')
                    ->where('print_jobs.state', 'held'), 'held')
                ->simplePaginate(20)->withQueryString()
                ->through(fn (object $order): array => [
                    ...$this->summary($order),
                    'files' => (int) $order->files,
                    'auto' => (bool) $order->auto,
                    'held' => (int) $order->held,
                    'openUrl' => route('orders.index', ['tab' => $tab, 'order' => $order->id]),
                    'doneUrl' => route('orders.done', ['order' => $order->id, 'tab' => $tab]),
                ])),
            'order' => fn () => $selected === 0 ? null : $this->opened($workspace, $request->user(), $billing, $selected, $tab),
            'agents' => fn () => PrintAgents::panel($request, $workspace),
            // The shop's own price list for printing: an owner's or a manager's to set.
            'prices' => $billing && ServiceJobs::canManage($request->user(), $workspace->tenant_id) ? [
                'values' => (object) PrintBills::prices($workspace->tenant_id),
                'kinds' => PrintBills::kinds(),
                'saveUrl' => route('orders.prices', ['tab' => $tab]),
            ] : null,
        ])->toResponse($request)->withHeaders(FileTransfers::PRIVATE_HEADERS);
    }

    public function start(Request $request, int $order): RedirectResponse
    {
        PrintOrders::start(PrintOrders::workspace($request), $order);

        return $this->back($request, $order);
    }

    public function take(Request $request, int $order): RedirectResponse
    {
        PrintOrders::take(PrintOrders::workspace($request), $order);

        return $this->back($request, $order);
    }

    public function retry(Request $request, int $order): RedirectResponse
    {
        PrintOrders::retry(PrintOrders::workspace($request), $order, $request->user()->getKey());

        return $this->back($request, $order);
    }

    public function printed(Request $request, int $order): RedirectResponse
    {
        $workspace = PrintOrders::workspace($request);
        $data = $request->validate([
            'sides' => ['required', 'integer', 'in:1,2'],
            'paper' => ['required', 'string', 'in:'.implode(',', PrintOrders::PAPERS)],
            'jobs' => ['required', 'array', 'list', 'min:1', 'max:'.FileTransfers::MAX_FILES],
            'jobs.*.id' => ['required', 'integer', 'distinct'],
            'jobs.*.colour' => ['required', 'boolean'],
            'jobs.*.copies' => ['required', 'integer', 'between:1,'.PrintOrders::MAX_COPIES],
            'jobs.*.range' => ['nullable', 'string', 'max:100', 'regex:/\A[0-9]+(-[0-9]+)?(,[0-9]+(-[0-9]+)?)*\z/'],
            // Empty for a file that could not be drawn here and was printed after downloading it.
            'jobs.*.pages' => ['present', 'nullable', 'integer', 'between:1,'.PrintOrders::MAX_PAGES],
        ], [
            'jobs.*.copies.between' => __('orders.copies', ['max' => PrintOrders::MAX_COPIES]),
            'jobs.*.range.regex' => __('orders.range'),
        ]);
        PrintOrders::printed($workspace, $order, $data['jobs'], (int) $data['sides'], $data['paper'], $request->user()->getKey());

        return $this->back($request, $order);
    }

    public function done(Request $request, int $order): RedirectResponse
    {
        $workspace = PrintOrders::workspace($request);
        // Handed over from the list: the list stays, and an order opened beside it stays open.
        $back = $this->back($request, max(0, $request->integer('keep')));
        try {
            PrintOrders::done($workspace, $order, $request->user()->getKey(), $request->boolean('unpaid_ok'));
        } catch (ValidationException $error) {
            return $back->withErrors($error->errors());
        }

        return $back;
    }

    public function close(Request $request, int $order): RedirectResponse
    {
        $workspace = PrintOrders::workspace($request);
        abort_unless(PrintBills::canBill($request->user(), $workspace->tenant_id), 403);
        try {
            PrintOrders::close($workspace, $order, $request->user()->getKey());
        } catch (ValidationException $error) {
            return $this->back($request, $order)->withErrors($error->errors());
        }

        return $this->back($request, $order);
    }

    public function reopen(Request $request, int $order): RedirectResponse
    {
        PrintOrders::reopen(PrintOrders::workspace($request), $order, $request->user()->getKey());

        return $this->back($request, $order);
    }

    public function prices(Request $request): RedirectResponse
    {
        $workspace = PrintOrders::workspace($request);
        abort_unless(PrintBills::canBill($request->user(), $workspace->tenant_id), 403);
        $prices = $request->input('prices');
        if (is_array($prices)) {
            $request->merge(['prices' => array_map(fn (mixed $price): mixed => is_string($price) ? Money::normalizeInput($price) : $price, $prices)]);
        }
        $data = $request->validate([
            'prices' => ['present', 'array:'.implode(',', PrintBills::kinds())],
            'prices.*' => ['nullable', 'string', Money::INPUT_RULE],
        ], [], ['prices.*' => __('orders.fields.price')]);
        PrintBills::savePrices($workspace, $request->user(), $data['prices']);

        return $this->back($request, 0);
    }

    private function tab(Request $request): string
    {
        $tab = $request->query('tab');

        return is_string($tab) && array_key_exists($tab, self::TABS) ? $tab : 'open';
    }

    private function back(Request $request, int $order): RedirectResponse
    {
        return to_route('orders.index', array_filter(['tab' => $this->tab($request), 'order' => $order]))
            ->withHeaders(FileTransfers::PRIVATE_HEADERS);
    }

    /** @return array{id: int, number: int, name: string, mobile: ?string, state: string, counter: string, at: string} */
    private function summary(object $order): array
    {
        return [
            'id' => (int) $order->id,
            'number' => (int) $order->token_no,
            'name' => $order->customer_name,
            'mobile' => $order->customer_mobile,
            'state' => $order->state,
            'counter' => $order->counter_name,
            'at' => CarbonImmutable::parse($order->created_at)->toIso8601String(),
        ];
    }

    /** Adds to each row of the list where its money stands, when the shop keeps bills. */
    private function withMoney(object $workspace, bool $billing, Paginator $page): Paginator
    {
        $money = $billing ? PrintBills::states($workspace, $page->getCollection()->pluck('id')->all()) : [];

        return $page->through(fn (array $row): array => [...$row, 'money' => $money[$row['id']] ?? null]);
    }

    /** One order with its files, for printing. A file that has been removed keeps its job but has nothing to open. */
    private function opened(object $workspace, User $user, bool $billing, int $id, string $tab): array
    {
        $order = PrintOrders::query($workspace)->where('queue_tokens.id', $id)
            ->join('upload_counters', function (JoinClause $join): void {
                $join->on('upload_counters.id', '=', 'queue_tokens.upload_counter_id')
                    ->on('upload_counters.tenant_id', '=', 'queue_tokens.tenant_id');
            })
            ->first(['queue_tokens.*', 'upload_counters.name as counter_name']);
        abort_if($order === null, 404);
        $jobs = DB::table('print_jobs')->where('tenant_id', $workspace->tenant_id)->where('queue_token_id', $id)->orderBy('id')->get();
        // The PCs that hold or held a file of this order, to name them and to know whether one is still there.
        $agents = DB::table('print_agents')->where('tenant_id', $workspace->tenant_id)
            ->whereIn('id', $jobs->pluck('print_agent_id')->filter()->unique()->all())
            ->get(['id', 'name', 'last_seen_at', 'revoked_at'])->keyBy('id');
        $files = FileTransfers::inbox($workspace)->whereIn('files.id', $jobs->pluck('file_id')->filter()->all())
            ->get(['files.id', 'files.original_name', 'files.mime', 'files.scan_status'])->keyBy('id');

        return [
            ...$this->summary($order),
            'auto' => (bool) $order->auto,
            'jobs' => $jobs->map(function (object $job) use ($files, $agents): array {
                $file = $job->file_id === null ? null : $files->get($job->file_id);
                $settings = json_decode($job->settings, true, flags: JSON_THROW_ON_ERROR);
                $agent = $job->print_agent_id === null ? null : $agents->get($job->print_agent_id);

                return [
                    'id' => (int) $job->id,
                    'name' => $file?->original_name,
                    'kind' => $file === null ? null : (str_starts_with($file->mime, 'image/') ? 'image' : 'pdf'),
                    'previewUrl' => $file === null ? null : route('transfer.preview', $file->id),
                    'downloadUrl' => $file === null ? null : route('transfer.download', $file->id),
                    'unscanned' => $file?->scan_status === 'unscanned',
                    'colour' => (bool) $settings['colour'],
                    'copies' => (int) $job->copies,
                    'sides' => (int) $settings['sides'],
                    'paper' => $settings['paper'],
                    'range' => $settings['range'],
                    'printed' => $job->state === 'printed',
                    'state' => $job->state,
                    'problem' => $job->state === 'held' ? $job->problem : null,
                    'agent' => $agent?->name,
                    // With a PC that has gone quiet: it may or may not be on paper.
                    'stuck' => $job->state === 'sending'
                        && ($agent === null || $agent->revoked_at !== null || ! PrintAgents::online($agent->last_seen_at)),
                ];
            })->all(),
            'startUrl' => route('orders.start', ['order' => $id, 'tab' => $tab]),
            'printedUrl' => route('orders.printed', ['order' => $id, 'tab' => $tab]),
            'doneUrl' => route('orders.done', ['order' => $id, 'tab' => $tab, 'keep' => $id]),
            'takeUrl' => route('orders.take', ['order' => $id, 'tab' => $tab]),
            'retryUrl' => route('orders.retry', ['order' => $id, 'tab' => $tab]),
            'closeUrl' => route('orders.close', ['order' => $id, 'tab' => $tab]),
            'reopenUrl' => route('orders.reopen', ['order' => $id, 'tab' => $tab]),
            'bill' => $billing ? PrintBills::panel($workspace, $user, $order) : null,
        ];
    }
}
