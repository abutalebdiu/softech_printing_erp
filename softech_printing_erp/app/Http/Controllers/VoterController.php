<?php

namespace App\Http\Controllers;

use App\AuditLog;
use App\Http\Requests\SaveVoterRequest;
use App\VoterRecords;
use App\VoterSlips;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/** M09: one voter of a saved list, added, seen, corrected or removed by hand. */
class VoterController extends Controller
{
    public function create(Request $request, int $list): Response
    {
        [$tenantId, $record] = $this->open($request, $list);
        $next = (int) DB::table('voters')->where('tenant_id', $tenantId)->where('voter_list_id', $list)->max('serial') + 1;

        return Inertia::render('VoterForm', [
            'list' => ['id' => $list, 'title' => $record->title],
            'voter' => null,
            'nextSerial' => $next,
            'today' => VoterSlips::today(),
            'saveUrl' => route('voter-slips.voters.store', $list),
            'backUrl' => route('voter-slips.lists.show', $list),
        ]);
    }

    public function store(SaveVoterRequest $request, int $list): RedirectResponse
    {
        [$tenantId] = $this->open($request, $list);
        DB::transaction(function () use ($list, $request, $tenantId): void {
            $count = DB::table('voters')->where('tenant_id', $tenantId)->where('voter_list_id', $list)->count();
            if ($count >= VoterRecords::LIST_LIMIT) {
                throw ValidationException::withMessages(['name' => __('voter_slips.list_full', ['limit' => VoterRecords::LIST_LIMIT])]);
            }
            DB::table('voters')->insert(['tenant_id' => $tenantId, 'voter_list_id' => $list, ...VoterRecords::sealed($request->validated())]);
            VoterRecords::recount($tenantId, $list);
        });

        return to_route('voter-slips.lists.show', $list)->with('status', __('voter_slips.voter_saved'));
    }

    public function show(Request $request, int $list, int $voter): Response
    {
        [$tenantId, $record] = $this->open($request, $list);
        $centre = DB::table('voter_centres')->where('tenant_id', $tenantId)->where('id', $record->voter_centre_id)->value('name');

        return Inertia::render('VoterShow', [
            'list' => ['id' => $list, 'title' => $record->title, 'centre' => $centre],
            'voter' => VoterRecords::open($this->find($tenantId, $list, $voter)),
            'editUrl' => route('voter-slips.voters.edit', [$list, $voter]),
            'deleteUrl' => route('voter-slips.voters.destroy', [$list, $voter]),
            'makeUrl' => route('voter-slips.show', ['list' => $list, 'voter' => $voter]),
            'backUrl' => route('voter-slips.lists.show', $list),
        ]);
    }

    public function edit(Request $request, int $list, int $voter): Response
    {
        [$tenantId, $record] = $this->open($request, $list);

        return Inertia::render('VoterForm', [
            'list' => ['id' => $list, 'title' => $record->title],
            'voter' => VoterRecords::open($this->find($tenantId, $list, $voter)),
            'nextSerial' => null,
            'today' => VoterSlips::today(),
            'saveUrl' => route('voter-slips.voters.update', [$list, $voter]),
            'backUrl' => route('voter-slips.lists.show', $list),
        ]);
    }

    public function update(SaveVoterRequest $request, int $list, int $voter): RedirectResponse
    {
        [$tenantId] = $this->open($request, $list);
        $this->find($tenantId, $list, $voter);
        DB::table('voters')->where('tenant_id', $tenantId)->where('id', $voter)->update(VoterRecords::sealed($request->validated()));

        return to_route('voter-slips.lists.show', $list)->with('status', __('voter_slips.voter_saved'));
    }

    /** Allowed also when the authorization or the plan is not running: a voter may always be removed. */
    public function destroy(Request $request, int $list, int $voter): RedirectResponse
    {
        $tenantId = (int) $request->attributes->get('voterSlipWorkspace')->tenant_id;
        $this->find($tenantId, $list, $voter);
        DB::transaction(function () use ($list, $request, $tenantId, $voter): void {
            DB::table('voters')->where('tenant_id', $tenantId)->where('id', $voter)->delete();
            VoterRecords::recount($tenantId, $list);
            AuditLog::append(VoterSlips::VOTER_REMOVED, VoterSlips::DATASET, $tenantId, $tenantId, $request->user()->getKey(), ['list' => $list, 'rows' => 1]);
        });

        return to_route('voter-slips.lists.show', $list)->with('status', __('voter_slips.voter_deleted'));
    }

    /**
     * The list of the address, for a shop that may see and type voters today.
     *
     * @return array{0: int, 1: object}
     */
    private function open(Request $request, int $list): array
    {
        $tenantId = (int) $request->attributes->get('voterSlipWorkspace')->tenant_id;
        VoterSlips::ensureAllowed($tenantId);

        return [$tenantId, VoterRecords::list($tenantId, $list)];
    }

    private function find(int $tenantId, int $list, int $voter): object
    {
        $row = DB::table('voters')->where('tenant_id', $tenantId)->where('voter_list_id', $list)->where('id', $voter)->first();
        abort_if($row === null, 404);

        return $row;
    }
}
