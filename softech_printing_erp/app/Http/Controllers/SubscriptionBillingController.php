<?php

namespace App\Http\Controllers;

use App\Coupons;
use App\Http\Requests\SubmitSubscriptionPaymentRequest;
use App\Money;
use App\PlanCatalog;
use App\SitePages;
use App\SubscriptionAccess;
use App\SubscriptionPayment;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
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
        $coupon = $pending || $scheduled !== null ? null : $this->couponCheck($request, $workspace->tenant_id, $plans->getCollection());
        $history = $payments->join('subscriptions', function (JoinClause $join): void {
            $join->on('subscriptions.id', '=', 'subscription_payments.subscription_id')
                ->on('subscriptions.tenant_id', '=', 'subscription_payments.tenant_id');
        })->leftJoin('coupons', 'coupons.id', '=', 'subscription_payments.coupon_id')->orderByDesc('subscription_payments.id')->paginate(12, [
            'subscription_payments.id', 'subscription_payments.state', 'subscription_payments.amount', 'subscription_payments.submitted_ref',
            'subscription_payments.wallet', 'subscription_payments.sender_number', 'subscription_payments.created_at', 'subscription_payments.discount_amount', 'coupons.code as coupon_code',
            'subscriptions.starts_at', 'subscriptions.ends_at', 'subscriptions.terms_snapshot',
        ], 'payments_page')->withQueryString();

        return Inertia::render('ShopBilling', [
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en],
            'submitUrl' => route('subscription.billing.submit', $workspace->slug),
            'plansUrl' => route('subscription.show'),
            'requestKey' => Str::uuid()->toString(),
            'pending' => $pending,
            'scheduled' => $scheduled === null ? null : ['starts_at' => $scheduled->starts_at, 'ends_at' => $scheduled->ends_at, 'terms' => SubscriptionAccess::terms($scheduled)],
            'plans' => $plans->through(fn (object $plan): array => PlanCatalog::terms($plan, $modules->get($plan->id, collect()))),
            'coupon' => $coupon,
            'moduleNames' => PlanCatalog::names(),
            'instructions' => SitePages::view(SitePages::PAYMENT_PAGE, app()->getLocale()),
            'history' => $history->through(fn (object $record): array => [
                'id' => $record->id, 'state' => $record->state, 'amount' => Money::decimal((string) $record->amount),
                'reference' => $record->submitted_ref, 'submitted_at' => $record->created_at,
                'wallet' => $record->wallet, 'sender' => $record->sender_number,
                'coupon' => $record->coupon_code === null ? null : ['code' => $record->coupon_code, 'discount' => Money::decimal((string) $record->discount_amount), 'list' => Money::fromMinor(Money::minor((string) $record->amount) + Money::minor((string) $record->discount_amount))],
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

    /**
     * What a coupon code takes off each plan on this page, so the shop sees the price it will pay before
     * it sends the payment. Codes are only tried a few times a minute.
     *
     * @return array{code: string, error: string|null, quotes: array<string, array{discount: string, payable: string}|null>}|null
     */
    private function couponCheck(Request $request, int $tenantId, Collection $plans): ?array
    {
        $code = Coupons::normalize($request->query('coupon'));
        if ($code === null) {
            return null;
        }
        $key = 'coupon-check:'.$request->user()->getKey();
        if (RateLimiter::tooManyAttempts($key, 20)) {
            return ['code' => $code, 'error' => __('coupons.too_many'), 'quotes' => []];
        }
        RateLimiter::hit($key, 60);

        try {
            $coupon = Coupons::inspect($code, $tenantId);
        } catch (ValidationException $exception) {
            return ['code' => $code, 'error' => $exception->errors()['coupon_code'][0], 'quotes' => []];
        }

        return [
            'code' => $code, 'error' => null,
            'quotes' => $plans->mapWithKeys(fn (object $plan): array => [$plan->code => Coupons::apply($coupon, Money::decimal((string) $plan->price))])->all(),
        ];
    }
}
