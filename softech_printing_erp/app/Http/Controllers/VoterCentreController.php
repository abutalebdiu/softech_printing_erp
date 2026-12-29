<?php

namespace App\Http\Controllers;

use App\Http\Requests\SaveVoterCentreRequest;
use App\VoterRecords;
use App\VoterSlips;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

/** M09: the polling centres of a shop, typed once and set on the lists that vote there. */
class VoterCentreController extends Controller
{
    public function index(Request $request): Response
    {
        $tenantId = $this->tenant($request);
        $totals = DB::table('voter_lists')->where('tenant_id', $tenantId)->whereNotNull('voter_centre_id')->groupBy('voter_centre_id')
            ->selectRaw('voter_centre_id, COUNT(*) AS lists, SUM(voter_count) AS voters')->get()->keyBy('voter_centre_id');

        return Inertia::render('VoterCentres', [
            'gate' => VoterSlips::gate($tenantId),
            'centres' => DB::table('voter_centres')->where('tenant_id', $tenantId)->orderBy('name')->get(['id', 'name', 'address', 'note'])
                ->map(fn (object $centre): array => [
                    'id' => (int) $centre->id,
                    'name' => $centre->name,
                    'address' => $centre->address,
                    'lists' => (int) ($totals->get($centre->id)?->lists ?? 0),
                    'voters' => (int) ($totals->get($centre->id)?->voters ?? 0),
                    'showUrl' => route('voter-slips.centres.show', $centre->id),
                    'editUrl' => route('voter-slips.centres.edit', $centre->id),
                    'deleteUrl' => route('voter-slips.centres.destroy', $centre->id),
                ]),
            'createUrl' => route('voter-slips.centres.create'),
        ]);
    }

    public function show(Request $request, int $centre): Response
    {
        $tenantId = $this->tenant($request);
        $record = $this->find($tenantId, $centre);
        $lists = VoterRecords::lists($tenantId)->where('voter_lists.voter_centre_id', $centre)->get();

        return Inertia::render('VoterCentre', [
            'gate' => VoterSlips::gate($tenantId),
            'centre' => ['id' => $centre, 'name' => $record->name, 'address' => $record->address, 'note' => $record->note],
            'lists' => $lists->map(VoterRecords::listRow(...)),
            'editUrl' => route('voter-slips.centres.edit', $centre),
            'deleteUrl' => route('voter-slips.centres.destroy', $centre),
            'makeUrl' => route('voter-slips.show', ['centre' => $centre]),
            'backUrl' => route('voter-slips.centres.index'),
        ]);
    }

    public function create(Request $request): Response
    {
        return $this->form($request, null);
    }

    public function edit(Request $request, int $centre): Response
    {
        return $this->form($request, $centre);
    }

    /** A centre added from inside another page asks for JSON, so that page and what is typed on it stay. */
    public function store(SaveVoterCentreRequest $request): RedirectResponse|JsonResponse
    {
        $saved = $this->save($request, null);
        if (! $request->wantsJson()) {
            return to_route('voter-slips.centres.show', $saved)->with('status', __('voter_slips.centre_saved'));
        }

        return response()->json(['id' => $saved, 'name' => $request->validated('name')], 201);
    }

    public function update(SaveVoterCentreRequest $request, int $centre): RedirectResponse
    {
        $this->find($this->tenant($request), $centre);
        $this->save($request, $centre);

        return to_route('voter-slips.centres.show', $centre)->with('status', __('voter_slips.centre_saved'));
    }

    /** The lists of a deleted centre stay, with no centre set. */
    public function destroy(Request $request, int $centre): RedirectResponse
    {
        $tenantId = $this->tenant($request);
        $this->find($tenantId, $centre);
        DB::transaction(function () use ($centre, $tenantId): void {
            DB::table('voter_lists')->where('tenant_id', $tenantId)->where('voter_centre_id', $centre)->update(['voter_centre_id' => null]);
            DB::table('voter_centres')->where('tenant_id', $tenantId)->where('id', $centre)->delete();
        });

        return to_route('voter-slips.centres.index')->with('status', __('voter_slips.centre_deleted'));
    }

    private function form(Request $request, ?int $centre): Response
    {
        $tenantId = $this->tenant($request);
        VoterSlips::ensureAllowed($tenantId);
        $record = $centre === null ? null : $this->find($tenantId, $centre);

        return Inertia::render('VoterCentreForm', [
            'centre' => $record === null ? null : ['id' => $centre, 'name' => $record->name, 'address' => $record->address, 'note' => $record->note],
            'lists' => DB::table('voter_lists')->where('tenant_id', $tenantId)->orderByDesc('id')->get(['id', 'title', 'voter_centre_id'])
                ->map(fn (object $list): array => ['id' => (int) $list->id, 'title' => $list->title, 'centreId' => $list->voter_centre_id === null ? null : (int) $list->voter_centre_id]),
            'saveUrl' => $centre === null ? route('voter-slips.centres.store') : route('voter-slips.centres.update', $centre),
            'backUrl' => route('voter-slips.centres.index'),
        ]);
    }

    private function save(SaveVoterCentreRequest $request, ?int $centre): int
    {
        $tenantId = $this->tenant($request);
        $data = $request->validated();
        DB::transaction(function () use (&$centre, $data, $tenantId): void {
            $row = ['name' => $data['name'], 'address' => $data['address'] ?? null, 'note' => $data['note'] ?? null, 'updated_at' => now()];
            if ($centre === null) {
                $centre = DB::table('voter_centres')->insertGetId([...$row, 'tenant_id' => $tenantId, 'created_at' => now()]);
            } else {
                DB::table('voter_centres')->where('tenant_id', $tenantId)->where('id', $centre)->update($row);
            }
            if (array_key_exists('lists', $data)) {
                $lists = DB::table('voter_lists')->where('tenant_id', $tenantId);
                (clone $lists)->where('voter_centre_id', $centre)->whereNotIn('id', $data['lists'])->update(['voter_centre_id' => null]);
                (clone $lists)->whereIn('id', $data['lists'])->update(['voter_centre_id' => $centre]);
            }
        });

        return $centre;
    }

    private function find(int $tenantId, int $centre): object
    {
        $row = DB::table('voter_centres')->where('tenant_id', $tenantId)->where('id', $centre)->first();
        abort_if($row === null, 404);

        return $row;
    }

    private function tenant(Request $request): int
    {
        return (int) $request->attributes->get('voterSlipWorkspace')->tenant_id;
    }
}
