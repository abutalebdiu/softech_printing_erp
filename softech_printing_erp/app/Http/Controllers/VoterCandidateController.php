<?php

namespace App\Http\Controllers;

use App\Http\Requests\SaveVoterCandidateRequest;
use App\ListQuery;
use App\VoterCandidates;
use App\VoterSlips;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

/** M09: the candidates a shop prints slips for. */
class VoterCandidateController extends Controller
{
    public function index(Request $request): Response
    {
        $tenantId = $this->tenant($request);
        $term = ListQuery::term($request);
        $role = $request->query('role');
        $role = in_array($role, VoterCandidates::ROLES, true) ? $role : '';
        $candidates = ListQuery::contains(DB::table('voter_candidates')->where('tenant_id', $tenantId), $term, ['name', 'symbol_name'])
            ->when($role !== '', fn (Builder $query) => $query->where('role', $role))
            ->orderByDesc('id')
            ->paginate(25, ['id', 'name', 'role', 'union_name', 'ward', 'symbol_name', 'phone'])
            ->withQueryString()
            ->through(fn (object $candidate): array => [
                'id' => (int) $candidate->id,
                'name' => $candidate->name,
                'role' => $candidate->role,
                'union_name' => $candidate->union_name,
                'ward' => $candidate->ward,
                'symbol_name' => $candidate->symbol_name,
                'phone' => $candidate->phone,
                'showUrl' => route('voter-slips.candidates.show', $candidate->id),
                'editUrl' => route('voter-slips.candidates.edit', $candidate->id),
                'deleteUrl' => route('voter-slips.candidates.destroy', $candidate->id),
                'makeUrl' => route('voter-slips.show', ['candidate' => $candidate->id]),
            ]);

        return Inertia::render('VoterCandidates', [
            'gate' => VoterSlips::gate($tenantId),
            'candidates' => $candidates,
            'query' => ['q' => $term, 'role' => $role],
            'currentUrl' => route('voter-slips.candidates.index'),
            'createUrl' => route('voter-slips.candidates.create'),
        ]);
    }

    public function show(Request $request, int $candidate): Response
    {
        $tenantId = $this->tenant($request);
        $record = VoterCandidates::find($tenantId, $candidate);

        return Inertia::render('VoterCandidate', [
            'gate' => VoterSlips::gate($tenantId),
            'candidate' => VoterCandidates::describe($record),
            'picturesUrl' => route('voter-slips.candidates.pictures', $candidate),
            'editUrl' => route('voter-slips.candidates.edit', $candidate),
            'deleteUrl' => route('voter-slips.candidates.destroy', $candidate),
            'makeUrl' => route('voter-slips.show', ['candidate' => $candidate]),
            'backUrl' => route('voter-slips.candidates.index'),
        ]);
    }

    public function create(Request $request): Response
    {
        return $this->form($request, null);
    }

    public function edit(Request $request, int $candidate): Response
    {
        return $this->form($request, $candidate);
    }

    /** The pictures are sent on their own, so that lists of candidates stay small. */
    public function pictures(Request $request, int $candidate): JsonResponse
    {
        return response()->json(VoterCandidates::pictures(VoterCandidates::find($this->tenant($request), $candidate)));
    }

    public function store(SaveVoterCandidateRequest $request): RedirectResponse
    {
        $id = VoterCandidates::save($this->tenant($request), null, $request->validated());

        return to_route('voter-slips.candidates.show', $id)->with('status', __('voter_slips.candidate_saved'));
    }

    public function update(SaveVoterCandidateRequest $request, int $candidate): RedirectResponse
    {
        $tenantId = $this->tenant($request);
        VoterCandidates::find($tenantId, $candidate);
        VoterCandidates::save($tenantId, $candidate, $request->validated());

        return to_route('voter-slips.candidates.show', $candidate)->with('status', __('voter_slips.candidate_saved'));
    }

    public function destroy(Request $request, int $candidate): RedirectResponse
    {
        $tenantId = $this->tenant($request);
        VoterCandidates::find($tenantId, $candidate);
        VoterCandidates::delete($tenantId, $candidate);

        return to_route('voter-slips.candidates.index')->with('status', __('voter_slips.candidate_deleted'));
    }

    private function form(Request $request, ?int $candidate): Response
    {
        $tenantId = $this->tenant($request);
        VoterSlips::ensureAllowed($tenantId);
        $record = $candidate === null ? null : VoterCandidates::find($tenantId, $candidate);

        return Inertia::render('VoterCandidateForm', [
            'candidate' => $record === null ? null : VoterCandidates::describe($record),
            'picturesUrl' => $candidate === null ? null : route('voter-slips.candidates.pictures', $candidate),
            'roles' => VoterCandidates::ROLES,
            'rolesWithoutWard' => VoterCandidates::ROLES_WITHOUT_WARD,
            'saveUrl' => $candidate === null ? route('voter-slips.candidates.store') : route('voter-slips.candidates.update', $candidate),
            'backUrl' => route('voter-slips.candidates.index'),
        ]);
    }

    private function tenant(Request $request): int
    {
        return (int) $request->attributes->get('voterSlipWorkspace')->tenant_id;
    }
}
