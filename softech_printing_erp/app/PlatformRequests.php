<?php

namespace App;

use App\Http\Middleware\EnsurePlatformSecondFactor;
use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Everything waiting for the platform owner, one card per shop: a new shop, a premium payment and a voter slip
 * request (which is answered after a phone call). One approval answers them together; each can also be turned down on its own. The rules that guard each
 * decision stay where they are (ShopLifecycle, SubscriptionPayment, VoterSlips); this only calls them in order.
 */
final class PlatformRequests
{
    public const PARTS = ['shop', 'payment', 'voter'];

    /** Shops that have something waiting. */
    public static function waiting(): Builder
    {
        return DB::table('tenants')->where(fn (Builder $query) => $query
            ->where('tenants.status', 'pending')
            ->orWhereExists(fn (Builder $payment) => $payment->from('subscription_payments')
                ->whereColumn('subscription_payments.tenant_id', 'tenants.id')->where('subscription_payments.state', 'pending'))
            ->orWhereExists(fn (Builder $voter) => $voter->from('voter_slip_requests')
                ->whereColumn('voter_slip_requests.tenant_id', 'tenants.id')->where('voter_slip_requests.state', VoterSlipRequests::PENDING)));
    }

    public static function pendingPayment(int $tenantId): ?object
    {
        return SubscriptionPayment::forShop($tenantId)->where('state', 'pending')->orderBy('id')->first();
    }

    /**
     * What the cards show for one page of shops, read in a fixed number of queries.
     *
     * @param  Collection<int, object>  $shops  rows of {@see self::waiting()}
     * @return Collection<int, array<string, mixed>> keyed by shop id
     */
    public static function cards(Collection $shops): Collection
    {
        $ids = $shops->pluck('id')->all();
        $locale = app()->getLocale() === 'en' ? 'en' : 'bn';

        $owners = DB::table('audit_logs')->join('users', 'users.id', '=', 'audit_logs.user_id')
            ->leftJoin('districts', 'districts.id', '=', 'users.district_id')
            ->leftJoin('upazilas', 'upazilas.id', '=', 'users.upazila_id')
            ->whereIn('audit_logs.tenant_id', $ids)->where('audit_logs.event_code', 'tenant.registered')
            ->get(['audit_logs.tenant_id', 'users.id as user_id', 'users.name', 'users.email', 'users.email_verified_at', 'users.address',
                'districts.name_'.$locale.' as district', 'upazilas.name_'.$locale.' as upazila'])
            ->keyBy('tenant_id');
        $branches = DB::table('branches')->whereIn('tenant_id', $ids)->where('code', 'MAIN')->get(['tenant_id', 'name_bn', 'name_en'])->keyBy('tenant_id');
        $payments = DB::table('subscription_payments')
            ->join('subscriptions', function (JoinClause $join): void {
                $join->on('subscriptions.id', '=', 'subscription_payments.subscription_id')
                    ->on('subscriptions.tenant_id', '=', 'subscription_payments.tenant_id');
            })->leftJoin('coupons', 'coupons.id', '=', 'subscription_payments.coupon_id')
            ->whereIn('subscription_payments.tenant_id', $ids)->where('subscription_payments.state', 'pending')
            ->orderByDesc('subscription_payments.id')
            ->get(['subscription_payments.tenant_id', 'subscription_payments.amount', 'subscription_payments.submitted_ref', 'subscription_payments.wallet',
                'subscription_payments.sender_number', 'subscription_payments.created_at', 'subscriptions.terms_snapshot', 'coupons.code as coupon_code'])
            ->keyBy('tenant_id');
        $voters = VoterSlipRequests::table()->whereIn('tenant_id', $ids)->where('state', VoterSlipRequests::PENDING)->orderBy('id')->get()->keyBy('tenant_id');
        $trials = DB::table('subscriptions')->whereIn('tenant_id', $ids)->where('state', 'pending')
            ->whereNotExists(fn (Builder $query) => $query->from('subscription_payments')->whereColumn('subscription_payments.subscription_id', 'subscriptions.id'))
            ->orderBy('id')->get(['tenant_id', 'terms_snapshot'])->keyBy('tenant_id');

        // A transaction number that was already used is worth a second look before the money is counted again.
        $spent = DB::table('subscription_payments')->whereIn('external_ref', $payments->pluck('submitted_ref'))->pluck('external_ref');

        return $shops->mapWithKeys(function (object $shop) use ($owners, $branches, $payments, $voters, $trials, $spent): array {
            $payment = $payments->get($shop->id);
            $voter = $voters->get($shop->id);
            $trial = $trials->get($shop->id);
            $owner = $owners->get($shop->id);
            $branch = $branches->get($shop->id);

            return [$shop->id => [
                'slug' => $shop->slug, 'name_bn' => $shop->name_bn, 'name_en' => $shop->name_en, 'business_type' => $shop->business_type,
                'status' => $shop->status, 'registered_at' => $shop->created_at,
                'branch_bn' => $branch?->name_bn, 'branch_en' => $branch?->name_en,
                'owner' => $owner === null ? null : [
                    'name' => $owner->name, 'email' => $owner->email, 'verified' => $owner->email_verified_at !== null,
                    'verifyUrl' => $owner->email_verified_at !== null ? null : route('admin.customers.action', [$owner->user_id, 'verify-email']),
                    'address' => implode(', ', array_filter([$owner->address, $owner->upazila, $owner->district])),
                ],
                'trial' => $trial === null ? null : self::planName($trial),
                'payment' => $payment === null ? null : [
                    ...self::planName($payment), 'amount' => Money::decimal((string) $payment->amount), 'wallet' => $payment->wallet,
                    'sender' => $payment->sender_number, 'reference' => $payment->submitted_ref, 'submitted_at' => $payment->created_at,
                    'coupon' => $payment->coupon_code, 'used' => $spent->contains($payment->submitted_ref),
                ],
                'voter' => $voter === null ? null : [
                    'amount' => Money::decimal((string) $voter->amount), 'wallet' => $voter->wallet, 'sender' => $voter->sender_number,
                    'submitted_at' => $voter->created_at,
                ],
            ]];
        });
    }

    /**
     * Approves what a shop is waiting for. The shop opens (with its trial), the premium payment is recorded and the
     * voter slip work is switched on, all or none. A voter request left out stays waiting.
     *
     * @param  array<string, mixed>  $data  validated by ApproveShopRequestRequest
     */
    public static function approve(Request $request, string $slug, array $data): void
    {
        $actorId = $request->user()->getKey();

        DB::transaction(function () use ($actorId, $data, $request, $slug): void {
            $tenant = self::lock($request, $actorId, $slug);
            $payment = self::pendingPayment($tenant->id);
            $voter = filter_var($data['include_voter'] ?? false, FILTER_VALIDATE_BOOLEAN) ? VoterSlipRequests::pendingFor($tenant->id) : null;

            if ($payment !== null) {
                if (! filter_var($data['verified'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
                    throw ValidationException::withMessages(['verified' => __('requests.check_money')]);
                }
                if (! isset($data['confirmed_amount']) || Money::minor($data['confirmed_amount']) !== Money::minor((string) $payment->amount)) {
                    throw ValidationException::withMessages(['confirmed_amount' => __('requests.amount_mismatch')]);
                }
            }

            if ($tenant->status === 'pending') {
                ShopLifecycle::verify($request, $slug);
            }
            if ($payment !== null) {
                SubscriptionPayment::review($request, $payment->id, Money::decimal((string) $payment->amount));
            }
            if ($voter !== null) {
                VoterSlips::record($request, $slug, (int) $data['days']);
            }
        }, 3);
    }

    /**
     * Turns one thing down. Turning down a new shop also turns down what came with it.
     */
    public static function reject(Request $request, string $slug, string $part, string $reason): void
    {
        $actorId = $request->user()->getKey();

        DB::transaction(function () use ($actorId, $part, $reason, $request, $slug): void {
            $tenant = self::lock($request, $actorId, $slug);

            if ($part === 'shop') {
                abort_unless($tenant->status === 'pending', 409);
                ShopLifecycle::decline($request, $slug, $reason);
            }
            if ($part !== 'voter') {
                $payment = self::pendingPayment($tenant->id);
                if ($payment !== null) {
                    SubscriptionPayment::review($request, $payment->id, null);
                }
            }
            if ($part !== 'payment') {
                VoterSlipRequests::reject($tenant->id, $actorId, $reason);
            }
            if ($part === 'shop') {
                // The trial it asked for will never start.
                DB::table('subscriptions')->where('tenant_id', $tenant->id)->where('state', 'pending')->update(['state' => 'canceled', 'updated_at' => now()]);
            }
        }, 3);
    }

    /** Locks the deciding person and the shop, in the order the single decisions lock them. */
    private static function lock(Request $request, int $actorId, string $slug): object
    {
        $actor = User::query()->lockForUpdate()->findOrFail($actorId);
        abort_unless($actor->isSuperAdmin() && EnsurePlatformSecondFactor::confirmedFor($actor, $request->session()), 403);
        $tenant = DB::table('tenants')->where('slug', $slug)->lockForUpdate()->first(['id', 'status']);
        abort_if($tenant === null, 404);

        return $tenant;
    }

    /** @return array{plan_bn: string, plan_en: string} */
    private static function planName(object $subscription): array
    {
        $terms = SubscriptionAccess::terms($subscription);

        return ['plan_bn' => $terms['name_bn'], 'plan_en' => $terms['name_en']];
    }
}
