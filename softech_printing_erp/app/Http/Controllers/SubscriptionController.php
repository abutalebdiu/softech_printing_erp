<?php

namespace App\Http\Controllers;

use App\PlanCatalog;
use App\SubscriptionAccess;
use App\WorkspaceAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class SubscriptionController extends Controller
{
    public function show(Request $request): Response
    {
        $workspace = WorkspaceAccess::selected($request);
        abort_unless($workspace !== null && WorkspaceAccess::ownedShops($request->user())->where('tenants.id', $workspace->tenant_id)->exists(), 404);

        $current = SubscriptionAccess::effective($workspace->tenant_id);
        $latest = $current ?? DB::table('subscriptions')->where('tenant_id', $workspace->tenant_id)->whereIn('state', ['trial', 'active', 'grace'])
            ->where('starts_at', '<=', now())->orderByDesc('starts_at')->orderByDesc('id')->first();
        $next = SubscriptionAccess::scheduled($workspace->tenant_id);
        $available = DB::table('plans')->where('status', 'active')->where('trial_days', '>', 0)->orderBy('id')->paginate(12);
        $modules = PlanCatalog::modulesForPlans($available->getCollection()->pluck('id')->all());

        return Inertia::render('ShopSubscription', [
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en],
            'trialUrl' => route('subscription.trial', $workspace->slug),
            'trialAvailable' => $current === null && SubscriptionAccess::canStartTrial($workspace->tenant_id),
            'billingUrl' => route('subscription.billing.show', $workspace->slug),
            'dataUrl' => route('manage.data', $workspace->slug),
            'subscription' => $latest === null ? null : [
                'state' => $current?->state ?? 'expired',
                'ends_at' => $latest->ends_at,
                'days_left' => $current === null ? 0 : SubscriptionAccess::daysLeft($current),
                'terms' => SubscriptionAccess::terms($latest),
            ],
            'scheduled' => $next === null ? null : [
                'starts_at' => $next->starts_at, 'ends_at' => $next->ends_at, 'terms' => SubscriptionAccess::terms($next),
            ],
            'plans' => $available->through(fn (object $plan): array => PlanCatalog::terms($plan, $modules->get($plan->id, collect()))),
            'moduleNames' => PlanCatalog::names(),
        ]);
    }

    public function startTrial(Request $request, string $shop): RedirectResponse
    {
        $planCode = $request->validate(['plan_code' => ['required', 'string', 'max:32']])['plan_code'];
        SubscriptionAccess::startTrial($request, $shop, $planCode);

        return to_route('subscription.show');
    }

    public function modules(Request $request): JsonResponse
    {
        $workspace = WorkspaceAccess::selected($request);
        abort_if($workspace === null, 404);

        $current = SubscriptionAccess::effective($workspace->tenant_id);

        return response()->json([
            'modules' => $current === null ? [] : SubscriptionAccess::terms($current)['modules'],
        ])->header('Cache-Control', 'private, no-store');
    }
}
