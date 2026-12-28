<?php

namespace App\Http\Controllers;

use App\AuditLog;
use App\Http\Requests\RecordVoterSlipDatasetRequest;
use App\ShopSettings;
use App\SubscriptionAccess;
use App\UsageLog;
use App\VoterSlips;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

/**
 * M09 for a shop (FR-09-02 to 09-15). The list of voters is read, kept encrypted and printed in the browser of one
 * computer. This controller serves the page and takes in only counts and dates: how many slips a batch printed,
 * that a list was loaded or deleted, and for candidate slips the candidate's name. It never receives a voter's name
 * or number.
 */
class VoterSlipController extends Controller
{
    public function show(Request $request): Response
    {
        $workspace = $request->attributes->get('voterSlipWorkspace');
        $authorization = VoterSlips::authorization($workspace->tenant_id);
        $running = SubscriptionAccess::effective($workspace->tenant_id) !== null;

        return Inertia::render('VoterSlips', [
            'shop' => ['id' => $workspace->tenant_id, 'name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en, ...$this->address($workspace)],
            'authorization' => array_diff_key($authorization, ['reason' => 1]),
            'allowed' => $authorization['state'] === 'active' && $running,
            'planRunning' => $running,
            'batches' => VoterSlips::batches($workspace->tenant_id),
            'today' => VoterSlips::today(),
            'limits' => ['batch' => VoterSlips::BATCH_LIMIT, 'rows' => VoterSlips::DATASET_LIMIT],
            'printedUrl' => route('voter-slips.printed'),
            'datasetUrl' => route('voter-slips.dataset'),
        ]);
    }

    /**
     * Where the shop is, to start off the printer's line on a slip: the branch's address, or else the one printed on
     * the shop's bills. The person can type another on the page, and nothing typed there comes back to the server.
     *
     * @return array{address_bn: ?string, address_en: ?string}
     */
    private function address(object $workspace): array
    {
        $branch = DB::table('branches')->where('tenant_id', $workspace->tenant_id)->where('id', $workspace->branch_id)->value('address');
        $profile = ShopSettings::letterhead($workspace);

        return [
            'address_bn' => $branch ?: ($profile['address_bn'] ?? $profile['address_en']),
            'address_en' => $branch ?: ($profile['address_en'] ?? $profile['address_bn']),
        ];
    }

    /**
     * FR-09-11 and 09-12: a print batch is recorded as a count. Its slips are not listed anywhere. A batch of candidate
     * slips also says whose, and that the shop holds that candidate's written approval (FR-09-15).
     */
    public function printed(Request $request): RedirectResponse
    {
        $workspace = $request->attributes->get('voterSlipWorkspace');
        abort_unless(VoterSlips::allows($workspace->tenant_id), 403);
        $batch = $request->validate([
            'batch' => ['required', 'uuid'],
            'count' => ['required', 'integer', 'min:1', 'max:'.VoterSlips::BATCH_LIMIT],
            'candidate' => ['sometimes', 'required', 'string', 'max:'.VoterSlips::CANDIDATE_NAME_LIMIT],
            'candidate_approved' => $request->has('candidate') ? ['required', 'accepted'] : ['prohibited'],
        ]);

        UsageLog::record(
            $workspace->tenant_id,
            SubscriptionAccess::effective($workspace->tenant_id)->id,
            VoterSlips::METRIC,
            'voter-slip:'.$batch['batch'],
            (string) $batch['count'],
        );
        if (isset($batch['candidate'])) {
            VoterSlips::noteCandidate($workspace->tenant_id, $request->user()->getKey(), $batch['candidate']);
        }

        return back();
    }

    /** FR-09-13 and 09-15: that a list was loaded, with its last day, or that it was deleted and why. */
    public function dataset(RecordVoterSlipDatasetRequest $request): RedirectResponse
    {
        $workspace = $request->attributes->get('voterSlipWorkspace');
        $data = $request->validated();
        $loaded = $data['event'] === 'imported';

        AuditLog::append(
            $loaded ? VoterSlips::IMPORTED : VoterSlips::WIPED,
            VoterSlips::DATASET,
            $workspace->tenant_id,
            $workspace->tenant_id,
            $request->user()->getKey(),
            $loaded ? ['rows' => $data['rows'], 'expires_on' => $data['expires_on']] : ['rows' => $data['rows'], 'reason' => $data['reason']],
        );

        return back();
    }
}
