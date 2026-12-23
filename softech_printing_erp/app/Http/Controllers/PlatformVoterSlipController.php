<?php

namespace App\Http\Controllers;

use App\Http\Requests\RecordVoterSlipAuthorizationRequest;
use App\ShopLifecycle;
use App\VoterSlips;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

/** A platform reviewer records, replaces or ends the written authorization of one shop (FR-09-01, 09-15). */
class PlatformVoterSlipController extends Controller
{
    public function show(Request $request, string $shop): Response
    {
        $tenant = DB::table('tenants')->where('slug', $shop)->first(['id', 'slug', 'name_bn', 'name_en', 'status']);
        abort_if($tenant === null, 404);

        return Inertia::render('PlatformVoterSlip', [
            'shop' => ['slug' => $tenant->slug, 'name_bn' => $tenant->name_bn, 'name_en' => $tenant->name_en, 'status' => $tenant->status],
            'authorization' => VoterSlips::authorization($tenant->id),
            'insider' => ShopLifecycle::isInsider($request->user(), $tenant->id),
            'history' => VoterSlips::history($tenant->id),
            'batches' => VoterSlips::batches($tenant->id),
            'today' => VoterSlips::today(),
            'limits' => ['retention' => VoterSlips::RETENTION_LIMIT],
            'recordUrl' => route('admin.voter-slips.record', $tenant->slug),
            'revokeUrl' => route('admin.voter-slips.revoke', $tenant->slug),
            'backUrl' => route('admin.shops.show', $tenant->slug),
        ]);
    }

    public function record(RecordVoterSlipAuthorizationRequest $request, string $shop): RedirectResponse
    {
        VoterSlips::record($request, $shop, $request->safe()->only(['reference', 'authority', 'election', 'scope', 'valid_from', 'valid_to', 'retention_days']));

        return to_route('admin.voter-slips.show', $shop);
    }

    public function revoke(Request $request, string $shop): RedirectResponse
    {
        abort_unless($request->user()->canReviewShops(), 403);
        $data = $request->validate(['reason' => ['required', 'string', 'min:5', 'max:500']], ['reason.*' => __('shop_lifecycle.reason')]);
        VoterSlips::revoke($request, $shop, $data['reason']);

        return to_route('admin.voter-slips.show', $shop);
    }
}
