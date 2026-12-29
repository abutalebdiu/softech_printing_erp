<?php

namespace App\Http\Controllers;

use App\Http\Requests\ApproveSubscriptionPaymentRequest;
use App\ListQuery;
use App\Money;
use App\SitePages;
use App\SubscriptionAccess;
use App\SubscriptionPayment;
use App\WorkspaceAccess;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class PlatformBillingController extends Controller
{
    public function index(Request $request): Response
    {
        $state = $request->query('state');
        $state = in_array($state, ['paid', 'rejected'], true) ? $state : 'pending';
        $actor = $request->user();
        $term = ListQuery::term($request);
        $payments = DB::table('subscription_payments')->join('tenants', 'tenants.id', '=', 'subscription_payments.tenant_id')
            ->join('subscriptions', function (JoinClause $join): void {
                $join->on('subscriptions.id', '=', 'subscription_payments.subscription_id')
                    ->on('subscriptions.tenant_id', '=', 'subscription_payments.tenant_id');
            })->leftJoin('coupons', 'coupons.id', '=', 'subscription_payments.coupon_id')->where('subscription_payments.state', $state)
            ->when(! $actor->isSuperAdmin(), fn (Builder $query) => $query->where('subscription_payments.submitted_by', '!=', $actor->getKey())
                ->whereNotIn('subscription_payments.tenant_id', WorkspaceAccess::ownedShops($actor)->select('tenants.id')))
            ->tap(fn (Builder $query) => ListQuery::contains($query, $term, ['subscription_payments.submitted_ref', 'subscription_payments.sender_number', 'tenants.name_bn', 'tenants.name_en', 'tenants.slug']))
            ->orderByDesc('subscription_payments.id')->paginate(15, [
                'subscription_payments.id', 'subscription_payments.amount', 'subscription_payments.submitted_ref',
                'subscription_payments.wallet', 'subscription_payments.sender_number', 'subscription_payments.created_at', 'subscription_payments.discount_amount', 'coupons.code as coupon_code', 'tenants.name_bn', 'tenants.name_en', 'tenants.slug',
                'subscriptions.terms_snapshot', 'subscriptions.starts_at', 'subscriptions.ends_at',
            ])->appends(array_filter(['state' => $state, 'q' => $term]));

        $instructions = SitePages::platform()->where('slug', SitePages::PAYMENT_PAGE)->first(['id', 'state']);

        return Inertia::render('PlatformBilling', [
            'state' => $state,
            'query' => ['q' => $term, 'sort' => '', 'dir' => 'desc'],
            'instructions' => [
                'published' => $instructions?->state === 'published',
                'url' => ! $actor->canManagePlans() ? null : ($instructions === null
                    ? route('admin.pages.create', ['slug' => SitePages::PAYMENT_PAGE])
                    : route('admin.pages.edit', $instructions->id)),
            ],
            'payments' => $payments->through(fn (object $record): array => [
                'id' => $record->id, 'name_bn' => $record->name_bn, 'name_en' => $record->name_en, 'shop_code' => $record->slug,
                'amount' => Money::decimal((string) $record->amount), 'reference' => $record->submitted_ref, 'submitted_at' => $record->created_at,
                'wallet' => $record->wallet, 'sender' => $record->sender_number,
                'coupon' => $record->coupon_code === null ? null : ['code' => $record->coupon_code, 'discount' => Money::decimal((string) $record->discount_amount), 'list' => Money::fromMinor(Money::minor((string) $record->amount) + Money::minor((string) $record->discount_amount))],
                'starts_at' => $state === 'paid' ? $record->starts_at : null, 'ends_at' => $state === 'paid' ? $record->ends_at : null,
                'terms' => SubscriptionAccess::terms($record),
                'approveUrl' => $state === 'pending' ? route('admin.billing.approve', $record->id) : null,
                'rejectUrl' => $state === 'pending' ? route('admin.billing.reject', $record->id) : null,
            ]),
        ]);
    }

    public function approve(ApproveSubscriptionPaymentRequest $request, string $payment): RedirectResponse
    {
        SubscriptionPayment::review($request, (int) $payment, Money::decimal($request->validated('confirmed_amount')));

        return to_route('admin.billing.index')->with('status', __('billing.approved'));
    }

    public function reject(Request $request, string $payment): RedirectResponse
    {
        SubscriptionPayment::review($request, (int) $payment, null);

        return to_route('admin.billing.index')->with('status', __('billing.rejected'));
    }
}
