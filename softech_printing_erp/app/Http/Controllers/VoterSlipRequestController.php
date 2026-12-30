<?php

namespace App\Http\Controllers;

use App\Http\Requests\SubmitVoterSlipRequest;
use App\SubscriptionPayment;
use App\VoterSlipRequests;
use Illuminate\Http\RedirectResponse;

/** The voter slip card on the owner's dashboard sends what was paid. */
class VoterSlipRequestController extends Controller
{
    public function store(SubmitVoterSlipRequest $request): RedirectResponse
    {
        $workspace = SubscriptionPayment::ownerWorkspace($request);
        VoterSlipRequests::ask($workspace->tenant_id, (int) $request->user()->getKey(), $request->validated());

        return to_route('dashboard')->with('status', __('requests.voter_submitted'));
    }
}
