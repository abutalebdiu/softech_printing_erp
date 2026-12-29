<?php

namespace App\Http\Controllers;

use App\AuditLog;
use App\Http\Requests\RestoreVoterBackupRequest;
use App\VoterBackup;
use App\VoterSlips;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

/**
 * M09: a shop's own copy of its lists, centres and candidates. The browser locks the copy with a passphrase the
 * server never sees.
 */
class VoterBackupController extends Controller
{
    public function show(Request $request): Response
    {
        $tenantId = $this->tenant($request);

        return Inertia::render('VoterBackup', [
            'gate' => VoterSlips::gate($tenantId),
            'counts' => [
                'lists' => DB::table('voter_lists')->where('tenant_id', $tenantId)->count(),
                'voters' => (int) DB::table('voter_lists')->where('tenant_id', $tenantId)->sum('voter_count'),
                'centres' => DB::table('voter_centres')->where('tenant_id', $tenantId)->count(),
                'candidates' => DB::table('voter_candidates')->where('tenant_id', $tenantId)->count(),
            ],
            'dataUrl' => route('voter-slips.backup.data'),
            'restoreUrl' => route('voter-slips.backup.restore'),
        ]);
    }

    public function data(Request $request): JsonResponse
    {
        $tenantId = $this->tenant($request);
        VoterSlips::ensureAllowed($tenantId);
        $copy = VoterBackup::export($tenantId);
        AuditLog::append(VoterSlips::DOWNLOADED, VoterSlips::DATASET, $tenantId, $tenantId, $request->user()->getKey(), ['kind' => 'backup', 'lists' => count($copy['lists'])]);

        return response()->json($copy);
    }

    public function restore(RestoreVoterBackupRequest $request): JsonResponse
    {
        $added = VoterBackup::restore($this->tenant($request), $request->user()->getKey(), $request->validated());

        return response()->json($added);
    }

    private function tenant(Request $request): int
    {
        return (int) $request->attributes->get('voterSlipWorkspace')->tenant_id;
    }
}
