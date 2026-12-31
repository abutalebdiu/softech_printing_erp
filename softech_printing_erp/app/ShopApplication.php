<?php

namespace App;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Everything a person settles when they open a shop, on one page: the shop itself and the package (free trial or
 * premium, with its payment). The platform owner then sees it together and answers it (App\PlatformRequests).
 */
final class ShopApplication
{
    public const BUSINESS_TYPES = ['studio', 'computer_shop', 'photocopy_shop', 'printing_press'];

    /**
     * What the form needs to offer a shop: the packages and where to send the money.
     *
     * @return array<string, mixed>
     */
    public static function formProps(): array
    {
        return [
            'offers' => PlanCatalog::offers(),
            // Whether a new shop on the free trial opens without waiting for approval.
            'autoTrial' => PlatformOptions::autoApprovesTrials() && ! PlatformOptions::requiresUserApproval(),
            'emailCheck' => PlatformOptions::requiresEmailVerification(),
            'instructions' => SitePages::view(SitePages::PAYMENT_PAGE, app()->getLocale()),
        ];
    }

    /**
     * What a shop asked for and where each thing stands, for its registration page.
     *
     * @return array{plan: ?array{name_bn: string, name_en: string, kind: string, state: string}}
     */
    public static function asked(int $tenantId): array
    {
        $term = DB::table('subscriptions')->where('tenant_id', $tenantId)->orderByDesc('id')->first();
        $plan = null;
        if ($term !== null) {
            $terms = SubscriptionAccess::terms($term);
            $payment = SubscriptionPayment::forShop($tenantId)->where('subscription_id', $term->id)->value('state');
            $plan = [
                'name_bn' => $terms['name_bn'] ?? '', 'name_en' => $terms['name_en'] ?? '',
                'kind' => $payment === null ? 'trial' : 'paid',
                'state' => $payment ?? ($term->state === 'pending' ? 'pending' : 'paid'),
            ];
        }

        return ['plan' => $plan];
    }

    /**
     * The rules for the shop and what is asked for with it.
     *
     * @param  array<string, mixed>  $input  what was sent, after {@see self::normalize()}
     * @return array<string, list<mixed>>
     */
    public static function rules(array $input, bool $planRequired): array
    {
        $offers = array_column(PlanCatalog::offers(), null, 'code');
        $code = $input['plan_code'] ?? null;
        $paidPlan = is_string($code) && ($offers[$code]['kind'] ?? null) === 'paid';

        return [
            'name_bn' => ['required', 'string', 'max:160'],
            'name_en' => ['nullable', 'string', 'max:160'],
            'slug' => ['bail', 'required', 'string', 'max:100', 'regex:/\A[a-z0-9]+(?:-[a-z0-9]+)*\z/', Rule::unique('tenants', 'slug')],
            'business_type' => ['required', Rule::in(self::BUSINESS_TYPES)],
            'branch_name_bn' => ['required', 'string', 'max:120'],
            'branch_name_en' => ['nullable', 'string', 'max:120'],
            'plan_code' => [$planRequired && $offers !== [] ? 'required' : 'nullable', 'string', Rule::in(array_keys($offers))],
            ...($paidPlan ? self::paymentRules() : []),
        ];
    }

    /** @return array<string, list<mixed>> */
    public static function paymentRules(): array
    {
        return [
            'wallet' => ['required', 'string', Rule::in(SubscriptionPayment::WALLETS)],
            // A Rocket account is the mobile number with one more digit.
            'sender_number' => ['required', 'string', 'regex:/\A01[3-9][0-9]{8,9}\z/'],
            'transaction_ref' => ['required', 'string', 'max:120', 'regex:~\A[A-Z0-9][A-Z0-9._/-]*\z~'],
            'expected_amount' => ['required', 'string', Money::INPUT_RULE],
        ];
    }

    /** @return array<string, string> */
    public static function messages(): array
    {
        return [
            'slug.regex' => __('Use English letters, numbers, and single hyphens in the shop link.'),
            'slug.unique' => __('This shop link is already in use.'),
        ];
    }

    /** @return array<string, string> */
    public static function attributes(): array
    {
        return __('requests.fields');
    }

    /**
     * Puts typed values in the form they are kept in: a lower-case link name, a transaction number in capitals, and
     * phone numbers and amounts in Latin digits.
     *
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public static function normalize(array $input): array
    {
        $changes = [];
        if (is_string($input['slug'] ?? null)) {
            $changes['slug'] = Str::lower(trim($input['slug']));
        }
        if (is_string($input['transaction_ref'] ?? null)) {
            $changes['transaction_ref'] = Str::upper(trim($input['transaction_ref']));
        }
        if (is_string($input['sender_number'] ?? null)) {
            $number = Money::normalizeInput($input['sender_number']);
            $changes['sender_number'] = preg_replace('/\A\+?88(?=01)/', '', str_replace([' ', '-'], '', $number));
        }

        return $changes;
    }

    /**
     * The money the person was asked to send must be what it costs now: a price that changed while the page was open
     * is refused rather than recorded short.
     *
     * @param  array<string, mixed>  $details  validated by {@see self::rules()}
     */
    public static function checkAmount(array $details): void
    {
        $plan = self::offer($details);

        if ($plan !== null && $plan['kind'] === 'paid' && Money::minor($details['expected_amount']) !== Money::minor($plan['price'])) {
            throw ValidationException::withMessages(['expected_amount' => __('requests.amount_changed')]);
        }
    }

    /**
     * Creates the pending shop with its main branch and owner, and records what was asked for with it. Run inside a
     * transaction; the caller has already decided that this person may open a shop.
     *
     * @param  array<string, mixed>  $details  validated by {@see self::rules()}
     */
    public static function open(User $owner, array $details): int
    {
        $timestamp = now();
        $tenantId = DB::table('tenants')->insertGetId([
            'slug' => $details['slug'],
            'name_bn' => $details['name_bn'],
            'name_en' => $details['name_en'] ?? null,
            'business_type' => $details['business_type'],
            'status' => 'pending',
            'created_at' => $timestamp,
            'updated_at' => $timestamp,
        ]);
        $branchId = DB::table('branches')->insertGetId([
            'tenant_id' => $tenantId,
            'code' => 'MAIN',
            'name_bn' => $details['branch_name_bn'],
            'name_en' => $details['branch_name_en'] ?? null,
            'created_at' => $timestamp,
            'updated_at' => $timestamp,
        ]);
        $membershipId = DB::table('memberships')->insertGetId([
            'tenant_id' => $tenantId,
            'user_id' => $owner->getKey(),
            'branch_id' => null,
            'all_branches' => true,
            'status' => 'active',
            'created_at' => $timestamp,
            'updated_at' => $timestamp,
        ]);

        TenantRoles::assign($owner, $tenantId, TenantRoles::OWNER);

        AuditLog::append('tenant.registered', 'tenant', $tenantId, $tenantId, $owner->getKey(), [
            'status' => 'pending',
            'branch_id' => $branchId,
            'membership_id' => $membershipId,
            'role' => TenantRoles::OWNER,
        ]);

        self::record($tenantId, (int) $owner->getKey(), $details);

        return $tenantId;
    }

    /** @param array<string, mixed> $details */
    private static function record(int $tenantId, int $actorId, array $details): void
    {
        $offer = self::offer($details);
        // A transaction number that already paid for something cannot pay again.
        if (($offer['kind'] ?? null) === 'paid' && SubscriptionPayment::referenceSpent($details['transaction_ref'])) {
            throw ValidationException::withMessages(['transaction_ref' => __('billing.reference_used')]);
        }
        if ($offer !== null) {
            $plan = DB::table('plans')->where('code', $offer['code'])->where('status', 'active')->lockForUpdate()->first();
            if ($plan === null) {
                throw ValidationException::withMessages(['plan_code' => __('billing.plan_unavailable')]);
            }
            if ($offer['kind'] === 'paid') {
                SubscriptionPayment::openWithShop($tenantId, $actorId, $plan, $details['wallet'], $details['sender_number'], $details['transaction_ref']);
            } else {
                SubscriptionAccess::requestTrial($tenantId, $plan);
            }
        }
    }

    /**
     * @param  array<string, mixed>  $details
     * @return array{code: string, name_bn: string, name_en: string, price: string, term_days: int, trial_days: int, kind: string}|null
     */
    private static function offer(array $details): ?array
    {
        $code = $details['plan_code'] ?? null;

        return $code === null ? null : (array_column(PlanCatalog::offers(), null, 'code')[$code] ?? null);
    }
}
