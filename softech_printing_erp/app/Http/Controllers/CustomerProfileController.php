<?php

namespace App\Http\Controllers;

use App\CustomerProfiles;
use App\Http\Requests\SaveCustomerProfileRequest;
use App\ListQuery;
use App\ServiceSelection;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;

class CustomerProfileController extends Controller
{
    public function index(Request $request): Response
    {
        $workspace = $request->attributes->get('customerWorkspace');
        $archived = $request->query('view') === 'archived';
        $order = ListQuery::sort($request, ['name' => 'asc', 'added' => 'desc'], 'name');
        $query = $this->directory($workspace, $archived)->reorder();
        if ($order['sort'] === 'name') {
            $query->orderBy('name', $order['dir']);
        }
        $query->orderBy('id', $order['dir']);

        return Inertia::render('CustomerDirectory', [
            'shop' => $this->shop($workspace),
            'customers' => $query->paginate(25, ['id', 'name', 'phone', 'created_at'])
                ->appends([...($archived ? ['view' => 'archived'] : []), ...ListQuery::carried($request, '', $order)])
                ->through(fn (object $customer): array => $this->summary($customer)),
            'query' => ['q' => '', ...$order],
            'archived' => $archived,
            'activeUrl' => route('customers.index'),
            'archiveUrl' => route('customers.index', ['view' => 'archived']),
            'searchUrl' => route('customers.search'),
            'createUrl' => route('customers.create'),
        ]);
    }

    public function search(Request $request): JsonResponse
    {
        $workspace = $request->attributes->get('customerWorkspace');
        $input = $request->validate(['term' => ['required', 'string', 'max:160'], 'archived' => ['required', 'boolean']]);
        $matches = CustomerProfiles::matching($this->directory($workspace, (bool) $input['archived']), $input['term'])
            ->limit(26)->get(['id', 'name', 'phone', 'created_at']);

        return response()->json([
            'customers' => $matches->take(25)->map(fn (object $customer): array => $this->summary($customer))->values(),
            'hasMore' => $matches->count() > 25,
        ]);
    }

    public function form(Request $request, ?int $customer = null): Response
    {
        $workspace = $request->attributes->get('customerWorkspace');
        $record = $customer === null ? null : CustomerProfiles::query($workspace)->where('id', $customer)->firstOrFail();
        $consents = $record === null ? null : CustomerProfiles::consents($workspace, $record->id);
        $latest = $consents === null ? null : (clone $consents)->first(['id', 'decision']);

        return Inertia::render('CustomerProfile', [
            'shop' => $this->shop($workspace),
            'indexUrl' => route('customers.index', $record?->archived_at !== null ? ['view' => 'archived'] : []),
            'actionUrl' => $record === null ? route('customers.store') : route('customers.update', $record->id),
            'profile' => $record === null ? null : [
                ...$this->summary($record),
                'email' => $record->email,
                'address' => $record->address,
                'archived' => $record->archived_at !== null,
                'revision' => CustomerProfiles::revision($record),
                'archiveUrl' => route('customers.archive', $record->id),
                'restoreUrl' => route('customers.restore', $record->id),
                'consentUrl' => route('customers.consent', $record->id),
                'jobsUrl' => route('jobs.index', ['customer' => $record->id]),
                'createJobUrl' => $record->archived_at === null ? route('jobs.create', ['customer' => $record->id]) : null,
            ],
            'latest' => $latest === null ? null : ['id' => (int) $latest->id, 'decision' => (bool) $latest->decision],
            'history' => $consents?->simplePaginate(10, ['id', 'decision', 'occurred_at'], 'consent_page')
                ->through(fn (object $event): array => [
                    'id' => (int) $event->id,
                    'decision' => (bool) $event->decision,
                    'occurredAt' => Carbon::parse($event->occurred_at)->toIso8601String(),
                ]),
        ]);
    }

    public function save(SaveCustomerProfileRequest $request, ?int $customer = null): RedirectResponse
    {
        $id = CustomerProfiles::save($request->attributes->get('customerWorkspace'), $request->user()->getKey(),
            $request->profile(), $customer, $request->validated('revision'), $request->boolean('confirm_duplicate'));

        return to_route('customers.edit', $id)->with('status', __('customers.saved'));
    }

    /**
     * A name and a phone typed while a job is taken or a bill made, so that nobody has to leave that page. A number
     * that is already in the list is pointed out first, as it is on the customer form.
     */
    public function quick(SaveCustomerProfileRequest $request): JsonResponse
    {
        $workspace = $request->attributes->get('customerWorkspace');
        $profile = $request->profile();
        if (! $request->boolean('confirm_duplicate')) {
            $other = CustomerProfiles::samePhone($workspace, $profile['phone']);
            if ($other !== null) {
                return response()->json(['existing' => [
                    'name' => $other->name,
                    // An archived profile cannot be put on a new job or bill.
                    'customer' => $other->archived_at === null ? ServiceSelection::customer($other) : null,
                ]]);
            }
        }
        $id = CustomerProfiles::save($workspace, $request->user()->getKey(), $profile, null, null, true);

        return response()->json(['customer' => ServiceSelection::customer((object) ['id' => $id, ...$profile])], 201);
    }

    public function consent(Request $request, int $customer): RedirectResponse
    {
        $input = $request->validate(['decision' => ['required', 'boolean'], 'previous' => ['required', 'integer', 'min:0']]);
        CustomerProfiles::recordConsent($request->attributes->get('customerWorkspace'), $request->user()->getKey(),
            $customer, (bool) $input['decision'], (int) $input['previous']);

        return to_route('customers.edit', $customer)->with('status', __('customers.consent_saved'));
    }

    public function archive(Request $request, int $customer): RedirectResponse
    {
        return $this->changeArchive($request, $customer, true);
    }

    public function restore(Request $request, int $customer): RedirectResponse
    {
        return $this->changeArchive($request, $customer, false);
    }

    private function changeArchive(Request $request, int $customer, bool $archive): RedirectResponse
    {
        CustomerProfiles::archive($request->attributes->get('customerWorkspace'), $request->user()->getKey(), $customer, $archive);

        return to_route('customers.edit', $customer)->with('status', __($archive ? 'customers.archived' : 'customers.restored'));
    }

    private function directory(object $workspace, bool $archived): Builder
    {
        $query = CustomerProfiles::query($workspace);
        $archived ? $query->whereNotNull('archived_at') : $query->whereNull('archived_at');

        return $query->orderBy('name')->orderBy('id');
    }

    /** @return array{id: int, name: string, phone: ?string, url: string} */
    private function summary(object $customer): array
    {
        return [
            'id' => (int) $customer->id, 'name' => $customer->name, 'phone' => $customer->phone, 'url' => route('customers.edit', $customer->id),
            'added' => $customer->created_at === null ? null : Carbon::parse($customer->created_at)->toIso8601String(),
        ];
    }

    /** @return array{name_bn: string, name_en: ?string} */
    private function shop(object $workspace): array
    {
        return ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en];
    }
}
