<?php

namespace App;

use App\Http\Middleware\EnsurePlatformSecondFactor;
use App\Http\Requests\SubmitSubscriptionPaymentRequest;
use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class SubscriptionPayment
{
    private const PROVIDER = 'manual';

    /** The mobile money apps a shop can say it paid with. */
    public const WALLETS = ['bkash', 'nagad', 'rocket', 'upay'];

    public static function ownerWorkspace(Request $request): object
    {
        $workspace = WorkspaceAccess::selected($request);
        abort_unless($workspace !== null && $workspace->slug === $request->route('shop')
            && WorkspaceAccess::ownedShops($request->user())->where('tenants.id', $workspace->tenant_id)->exists(), 404);

        return $workspace;
    }

    public static function forShop(int $tenantId): Builder
    {
        return DB::table('subscription_payments')->where('subscription_payments.tenant_id', $tenantId);
    }

    /** Whether a transaction number has already paid for something. */
    public static function referenceSpent(string $reference): bool
    {
        return DB::table('subscription_payments')->where('provider', self::PROVIDER)->where('external_ref', $reference)->exists();
    }

    /**
     * The premium a person pays for while opening a shop: a term and a payment that wait for review, like any other.
     * The shop is new, so it has no earlier payment to repeat and nothing to outgrow. Run inside a transaction.
     */
    public static function openWithShop(int $tenantId, int $actorId, object $plan, string $wallet, string $sender, string $reference): void
    {
        $terms = PlanCatalog::terms($plan, PlanCatalog::modulesForPlans([$plan->id])->get($plan->id, collect()));
        self::insertPending($tenantId, $actorId, $plan, $terms, [
            'submitted_ref' => $reference, 'amount' => Money::decimal((string) $plan->price), 'wallet' => $wallet,
            'sender_number' => $sender, 'idempotency_key' => Str::uuid()->toString(), 'coupon_id' => null, 'discount_amount' => '0.00',
        ]);
    }

    public static function submit(SubmitSubscriptionPaymentRequest $request): void
    {
        $workspace = self::ownerWorkspace($request);
        $input = $request->validated();
        $expected = Money::decimal($input['expected_amount']);
        $couponCode = Coupons::normalize($input['coupon_code'] ?? null);

        DB::transaction(function () use ($request, $workspace, $input, $expected, $couponCode): void {
            $actor = User::query()->lockForUpdate()->findOrFail($request->user()->getKey());
            abort_unless($actor->status === 'active' && $actor->hasVerifiedEmail(), 403);
            DB::table('tenants')->where('id', $workspace->tenant_id)->lockForUpdate()->firstOrFail();
            $tenantId = self::ownerWorkspace($request)->tenant_id;
            $payments = self::forShop($tenantId);

            $replay = (clone $payments)->where('idempotency_key', $input['idempotency_key'])->first();
            $pending = $replay === null ? (clone $payments)->where('state', 'pending')->first() : null;
            if ($replay !== null || $pending !== null) {
                $previous = $replay ?? $pending;
                $quote = DB::table('subscriptions')->where('tenant_id', $tenantId)->where('id', $previous->subscription_id)->firstOrFail();
                $sameCoupon = $couponCode === null
                    ? $previous->coupon_id === null
                    : $previous->coupon_id !== null && Coupons::platform()->where('id', $previous->coupon_id)->value('code') === $couponCode;
                if ($previous->submitted_ref === $input['reference'] && Money::decimal((string) $previous->amount) === $expected
                    && $previous->wallet === $input['wallet'] && $previous->sender_number === $input['sender_number']
                    && $sameCoupon && (SubscriptionAccess::terms($quote)['code'] ?? null) === $input['plan_code']) {
                    return;
                }

                throw ValidationException::withMessages(['reference' => __($replay === null ? 'billing.pending_exists' : 'billing.request_changed')]);
            }

            if ((clone $payments)->where('provider', self::PROVIDER)->where('external_ref', $input['reference'])->exists()) {
                throw ValidationException::withMessages(['reference' => __('billing.reference_used')]);
            }
            if (SubscriptionAccess::scheduled($tenantId) !== null) {
                throw ValidationException::withMessages(['plan_code' => __('billing.already_scheduled')]);
            }

            $plan = DB::table('plans')->where('status', 'active')->where('code', $input['plan_code'])->lockForUpdate()->first();
            $amount = $plan === null ? '0.00' : Money::decimal((string) $plan->price);
            $discount = '0.00';
            $coupon = null;
            if ($couponCode !== null && $amount !== '0.00') {
                ['coupon' => $coupon, 'discount' => $discount, 'payable' => $amount] = Coupons::quote($couponCode, $tenantId, $amount, lock: true);
            }
            if ($amount === '0.00' || $amount !== $expected) {
                throw ValidationException::withMessages(['plan_code' => __('billing.plan_unavailable')]);
            }
            $terms = PlanCatalog::terms($plan, PlanCatalog::modulesForPlans([$plan->id])->get($plan->id, collect()));
            self::checkLimits($tenantId, $terms, 'plan_code');
            self::insertPending($tenantId, $actor->getKey(), $plan, $terms, [
                'submitted_ref' => $input['reference'], 'amount' => $amount, 'wallet' => $input['wallet'],
                'sender_number' => $input['sender_number'], 'idempotency_key' => $input['idempotency_key'],
                'coupon_id' => $coupon?->id, 'discount_amount' => $discount,
            ]);
        }, 3);
    }

    /**
     * @param  array<string, mixed>  $terms
     * @param  array{submitted_ref: string, amount: string, wallet: string, sender_number: string, idempotency_key: string, coupon_id: ?int, discount_amount: string}  $payment
     */
    private static function insertPending(int $tenantId, int $actorId, object $plan, array $terms, array $payment): void
    {
        $now = now();
        $subscriptionId = DB::table('subscriptions')->insertGetId([
            'tenant_id' => $tenantId, 'plan_id' => $plan->id, 'state' => 'pending',
            'starts_at' => $now, 'ends_at' => $now, 'terms_snapshot' => json_encode($terms, JSON_THROW_ON_ERROR),
            'auto_renew' => false, 'created_at' => $now, 'updated_at' => $now,
        ]);
        $paymentId = DB::table('subscription_payments')->insertGetId([
            ...$payment, 'tenant_id' => $tenantId, 'subscription_id' => $subscriptionId, 'submitted_by' => $actorId,
            'provider' => self::PROVIDER, 'currency' => 'BDT', 'state' => 'pending', 'created_at' => $now, 'updated_at' => $now,
        ]);
        AuditLog::append('subscription.payment_submitted', 'subscription_payment', $paymentId, $tenantId, $actorId, [
            'subscription_id' => $subscriptionId, 'amount' => $payment['amount'], 'currency' => 'BDT',
        ] + ($payment['coupon_id'] === null ? [] : ['coupon_id' => $payment['coupon_id'], 'discount' => $payment['discount_amount']]));
    }

    public static function review(Request $request, int $id, ?string $amount): void
    {
        $lookup = DB::table('subscription_payments')->where('id', $id)->firstOrFail(['tenant_id', 'submitted_ref']);
        $approve = $amount !== null;

        try {
            DB::transaction(function () use ($request, $id, $lookup, $amount, $approve): void {
                $actor = User::query()->lockForUpdate()->findOrFail($request->user()->getKey());
                abort_unless($actor->canReviewBilling() && EnsurePlatformSecondFactor::confirmedFor($actor, $request->session()), 403);
                $tenant = DB::table('tenants')->where('id', $lookup->tenant_id)->lockForUpdate()->firstOrFail();
                $paymentQuery = self::forShop($tenant->id)->where('id', $id);
                $payment = (clone $paymentQuery)->lockForUpdate()->firstOrFail();
                // Nobody decides a payment of their own, except the super admin who owns the platform.
                abort_if(! $actor->isSuperAdmin() && ($payment->submitted_by === $actor->getKey()
                    || WorkspaceAccess::ownedShops($actor)->where('tenants.id', $tenant->id)->exists()), 403);

                $expected = Money::decimal((string) $payment->amount);
                if ($approve && ($amount !== $expected || $expected === '0.00' || $payment->currency !== 'BDT')) {
                    throw ValidationException::withMessages(['confirmed_amount' => __('billing.amount_mismatch')]);
                }
                $outcome = $approve ? 'paid' : 'rejected';
                if ($payment->state === $outcome) {
                    return;
                }
                if ($payment->state !== 'pending') {
                    throw ValidationException::withMessages(['payment' => __('billing.already_reviewed')]);
                }
                $quoteQuery = DB::table('subscriptions')->where('tenant_id', $tenant->id)->where('id', $payment->subscription_id);
                $quote = (clone $quoteQuery)->where('state', 'pending')->lockForUpdate()->firstOrFail();
                $now = now();
                $discount = Money::decimal((string) $payment->discount_amount);
                $details = ['subscription_id' => $quote->id, 'amount' => $expected, 'currency' => $payment->currency]
                    + ($payment->coupon_id === null ? [] : ['coupon_id' => $payment->coupon_id, 'discount' => $discount]);

                if ($approve) {
                    $terms = SubscriptionAccess::terms($quote);
                    $listPrice = Money::fromMinor(Money::minor($expected) + Money::minor($discount));
                    if ($tenant->status !== 'active' || ($terms['price'] ?? null) !== $listPrice) {
                        throw ValidationException::withMessages(['payment' => __('billing.cannot_activate')]);
                    }
                    if (SubscriptionAccess::scheduled($tenant->id) !== null) {
                        throw ValidationException::withMessages(['payment' => __('billing.already_scheduled')]);
                    }
                    self::checkLimits($tenant->id, $terms, 'payment');
                    // The plan that was bought starts at once. Only the running paid plan bought again waits, and is
                    // added after it.
                    $current = SubscriptionAccess::effective($tenant->id);
                    $renewal = $current !== null && $current->state !== 'trial' && (int) $current->plan_id === (int) $quote->plan_id;
                    $start = $renewal ? Carbon::parse($current->ends_at) : $now->copy();
                    $end = $start->copy()->addDays((int) $terms['term_days']);
                    if (! $renewal && $current !== null) {
                        if ($current->state === 'active') {
                            // Days already paid for on the other plan are not lost. Trial days are not carried.
                            $end->addSeconds((int) $now->diffInSeconds(Carbon::parse($current->ends_at)));
                        }
                        SubscriptionAccess::current()->where('tenant_id', $tenant->id)->update(['ends_at' => $now, 'updated_at' => $now]);
                        $details['replaced_subscription_id'] = $current->id;
                    }
                    $quoteQuery->update(['state' => 'active', 'starts_at' => $start, 'ends_at' => $end, 'updated_at' => $now]);
                    $details += ['starts_at' => $start->toDateTimeString(), 'ends_at' => $end->toDateTimeString()];
                    if ($payment->coupon_id !== null) {
                        UsageLog::record($tenant->id, $quote->id, 'coupon_redeemed', 'coupon:'.$payment->coupon_id.':payment:'.$id, at: $now);
                    }
                } else {
                    $quoteQuery->update(['state' => 'canceled', 'updated_at' => $now]);
                }
                $paymentQuery->update([
                    'state' => $outcome,
                    'external_ref' => $approve ? $payment->submitted_ref : null,
                    'paid_at' => $approve ? $now : null,
                    'updated_at' => $now,
                ]);
                AuditLog::append($approve ? 'subscription.payment_approved' : 'subscription.payment_rejected',
                    'subscription_payment', $id, $tenant->id, $actor->getKey(), $details);
            }, 3);
        } catch (UniqueConstraintViolationException $exception) {
            if ($approve && DB::table('subscription_payments')->where('provider', self::PROVIDER)->where('external_ref', $lookup->submitted_ref)->exists()) {
                throw ValidationException::withMessages(['payment' => __('billing.reference_used')]);
            }

            throw $exception;
        }
    }

    /** @param array<string, mixed> $terms */
    private static function checkLimits(int $tenantId, array $terms, string $field): void
    {
        if (! SubscriptionAccess::fits($tenantId, (int) $terms['branch_limit'], (int) $terms['staff_limit'])) {
            throw ValidationException::withMessages([$field => __('billing.capacity_exceeded')]);
        }
    }
}
