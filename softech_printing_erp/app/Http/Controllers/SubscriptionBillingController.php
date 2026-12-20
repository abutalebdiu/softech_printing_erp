<?php

namespace App\Http\Controllers;

use App\Http\Requests\SubmitSubscriptionPaymentRequest;
use App\Money;
use App\PlanCatalog;
use App\SubscriptionAccess;
use App\SubscriptionPayment;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;

class SubscriptionBillingController extends Controller
{
    public function show(Request $request): Response
    {
        $workspace = SubscriptionPayment::ownerWorkspace($request);
        $payments = SubscriptionPayment::forShop($workspace->tenant_id);
        $pending = (clone $payments)->where('state', 'pending')->exists();
        $scheduled = SubscriptionAccess::scheduled($workspace->tenant_id);
        $plans = DB::table('plans')->where('status', 'active')->where('price', '!=', '0.00')
            ->orderBy('id')->paginate(12, ['*'], 'plans_page')->withQueryString();
        $modules = PlanCatalog::modulesForPlans($plans->getCollection()->pluck('id')->all());
        $history = $payments->join('subscriptions', function (JoinClause $join): void {
            $join->on('subscriptions.id', '=', 'subscription_payments.subscription_id')
                ->on('subscriptions.tenant_id', '=', 'subscription_payments.tenant_id');
        })->orderByDesc('subscription_payments.id')->paginate(12, [
            'subscription_payments.id', 'subscription_payments.state', 'subscription_payments.amount', 'subscription_payments.submitted_ref',
            'subscription_payments.created_at', 'subscriptions.starts_at', 'subscriptions.ends_at', 'subscriptions.terms_snapshot',
        ], 'payments_page')->withQueryString();

        return Inertia::render('ShopBilling', [
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en],
            'submitUrl' => route('subscription.billing.submit', $workspace->slug),
            'plansUrl' => route('subscription.show'),
            'requestKey' => Str::uuid()->toString(),
            'pending' => $pending,
            'scheduled' => $scheduled === null ? null : ['starts_at' => $scheduled->starts_at, 'ends_at' => $scheduled->ends_at, 'terms' => SubscriptionAccess::terms($scheduled)],
            'plans' => $plans->through(fn (object $plan): array => PlanCatalog::terms($plan, $modules->get($plan->id, collect()))),
            'moduleNames' => PlanCatalog::MODULES,
            'history' => $history->through(fn (object $record): array => [
                'id' => $record->id, 'state' => $record->state, 'amount' => Money::decimal((string) $record->amount),
                'reference' => $record->submitted_ref, 'submitted_at' => $record->created_at,
                'starts_at' => $record->state === 'paid' ? $record->starts_at : null,
                'ends_at' => $record->state === 'paid' ? $record->ends_at : null,
                'terms' => SubscriptionAccess::terms($record),
            ]),
        ]);
    }

    public function submit(SubmitSubscriptionPaymentRequest $request): RedirectResponse
    {
        SubscriptionPayment::submit($request);

        return to_route('subscription.billing.show', $request->route('shop'))->with('status', __('billing.submitted'));
    }
}
