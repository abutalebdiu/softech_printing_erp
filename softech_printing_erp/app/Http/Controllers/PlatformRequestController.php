<?php

namespace App\Http\Controllers;

use App\Http\Requests\ApproveShopRequestRequest;
use App\Money;
use App\PlatformOptions;
use App\PlatformRequests;
use App\VoterSlipRequests;
use App\VoterSlips;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/** The platform owner's one page for new shops, premium payments and voter slip requests. */
class PlatformRequestController extends Controller
{
    public function index(): Response
    {
        $shops = PlatformRequests::waiting()->orderBy('tenants.id')
            ->paginate(10, ['tenants.id', 'tenants.slug', 'tenants.name_bn', 'tenants.name_en', 'tenants.business_type', 'tenants.status', 'tenants.created_at']);
        $cards = PlatformRequests::cards($shops->getCollection());

        return Inertia::render('PlatformRequests', [
            'requests' => $shops->through(fn (object $shop): array => [
                ...$cards[$shop->id],
                'approveUrl' => route('admin.requests.approve', $shop->slug),
                'rejectUrl' => route('admin.requests.reject', $shop->slug),
                'shopUrl' => route('admin.shops.show', $shop->slug),
            ]),
            // Said on the page, so that nobody wonders why new trial shops no longer wait here.
            'autoTrial' => PlatformOptions::autoApprovesTrials() && ! PlatformOptions::requiresUserApproval(),
            'settingsUrl' => route('admin.settings.index'),
            'voterFee' => VoterSlipRequests::fee(),
            'feeUrl' => route('admin.requests.fee'),
            'defaultDays' => VoterSlips::DEFAULT_DAYS,
            'maxDays' => VoterSlips::RETENTION_LIMIT,
        ]);
    }

    public function approve(ApproveShopRequestRequest $request, string $shop): RedirectResponse
    {
        PlatformRequests::approve($request, $shop, $request->validated());

        return to_route('admin.requests.index')->with('status', __('requests.approved'));
    }

    public function reject(Request $request, string $shop): RedirectResponse
    {
        $data = $request->validate([
            'part' => ['required', 'string', Rule::in(PlatformRequests::PARTS)],
            'reason' => ['required', 'string', 'min:5', 'max:500'],
        ], ['reason.*' => __('shop_lifecycle.reason')]);
        PlatformRequests::reject($request, $shop, $data['part'], $data['reason']);

        return to_route('admin.requests.index')->with('status', __('requests.rejected'));
    }

    public function fee(Request $request): RedirectResponse
    {
        if (is_string($request->input('fee'))) {
            $request->merge(['fee' => Money::normalizeInput($request->input('fee'))]);
        }
        $data = $request->validate(['fee' => ['required', 'string', Money::INPUT_RULE, 'not_regex:/\A0+(?:\.0+)?\z/']], [], __('requests.fields'));
        VoterSlipRequests::setFee($data['fee'], (int) $request->user()->getKey());

        return to_route('admin.requests.index')->with('status', __('requests.fee_saved'));
    }
}
