<?php

namespace Tests\Feature;

use App\AuditLog;
use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class PlatformDashboardTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_the_dashboard_needs_platform_access_and_a_second_factor(): void
    {
        $this->get(route('admin.home'))->assertRedirect(route('login'));
        $this->actingAs(User::factory()->create())->get(route('admin.home'))->assertForbidden();
        $this->actingAs($this->platformUser(['platform_shop_reviewer' => true]))
            ->get(route('admin.home'))->assertRedirect(route('admin.two-factor.show'));
    }

    public function test_each_role_sees_only_its_own_figures(): void
    {
        $this->signIn($this->platformUser(['platform_shop_reviewer' => true]));
        $this->get(route('admin.home'))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('PlatformDashboard', shouldExist: false)
            ->has('shops')->has('events')->where('subscriptions', null)->where('billing', null));

        $this->signIn($this->platformUser(['platform_plan_manager' => true]));
        $this->get(route('admin.home'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shops', null)->where('events', null)->has('subscriptions')->where('billing', null));

        $this->signIn($this->platformUser(['platform_billing_reviewer' => true]));
        $this->get(route('admin.home'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shops', null)->where('subscriptions', null)->has('billing'));
    }

    public function test_figures_count_shops_live_plans_and_this_months_dhaka_collections(): void
    {
        // 1 March 2027, 02:00 in Dhaka, which is still February in UTC.
        $this->travelTo('2027-02-28 20:00:00');
        $plan = $this->plan();
        $trial = $this->tenant('trial', 'active');
        $paid = $this->tenant('paid', 'active');
        $renewed = $this->tenant('renewed', 'active');
        $suspended = $this->tenant('suspended', 'suspended');
        $this->tenant('waiting', 'pending', now()->subDays(45));

        $this->term($trial, $plan, 'trial', now()->subDay(), now()->addDays(3));
        $paidTerm = $this->term($paid, $plan, 'active', now()->subDays(10), now()->addDays(20));
        $renewedTerm = $this->term($renewed, $plan, 'active', now()->subDays(27), now()->addDays(3));
        $this->term($renewed, $plan, 'active', now()->addDays(3), now()->addDays(33));
        $suspendedTerm = $this->term($suspended, $plan, 'active', now()->subDay(), now()->addDays(2));

        $payer = User::factory()->create();
        $this->payment($paid, $paidTerm, $payer, '250.50', 'paid', now()->subHour());
        $this->payment($renewed, $renewedTerm, $payer, '0.10', 'paid', now());
        // Paid in February, Dhaka time.
        $this->payment($suspended, $suspendedTerm, $payer, '999.00', 'paid', now()->subDays(2));
        $this->payment($trial, $this->term($trial, $plan, 'pending', now(), now()), $payer, '80.00', 'pending', null);
        AuditLog::append('tenant.suspended', 'tenant', $suspended, $suspended, $payer->id, ['reason' => 'Private note']);

        $this->signIn($this->platformUser([
            'platform_shop_reviewer' => true, 'platform_plan_manager' => true, 'platform_billing_reviewer' => true,
        ]));

        $this->get(route('admin.home'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shops.statuses', ['pending' => 1, 'active' => 3, 'suspended' => 1, 'archived' => 0])
            ->where('shops.registeredRecently', 4)
            ->where('subscriptions', ['activePlans' => 1, 'onTrial' => 1, 'paid' => 2, 'endingSoon' => 1])
            ->where('billing', ['pending' => 1, 'collectedThisMonth' => '250.60'])
            ->has('events', 1)->where('events.0.event', 'tenant.suspended')->missing('events.0.changes'));
    }

    public function test_the_dashboard_query_count_does_not_grow_with_the_number_of_shops(): void
    {
        $this->signIn($this->platformUser([
            'platform_shop_reviewer' => true, 'platform_plan_manager' => true, 'platform_billing_reviewer' => true,
        ]));
        $plan = $this->plan();

        $count = function (): int {
            $queries = 0;
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->get(route('admin.home'))->assertOk();
            $queries = count(DB::getQueryLog());
            DB::disableQueryLog();

            return $queries;
        };
        $seed = function (int $from, int $to) use ($plan): void {
            foreach (range($from, $to) as $number) {
                $tenant = $this->tenant('shop-'.$number, 'active');
                $this->term($tenant, $plan, 'active', now()->subDay(), now()->addDays(5));
                AuditLog::append('tenant.verified', 'tenant', $tenant, $tenant, null, []);
            }
        };

        $seed(1, 1);
        $few = $count();
        $seed(2, 25);

        $this->assertSame($few, $count());
    }

    /** @param array<string, bool> $capabilities */
    private function platformUser(array $capabilities): User
    {
        return User::factory()->create([...$capabilities, 'two_factor_secret' => (new Google2FA)->generateSecretKey()]);
    }

    private function signIn(User $user): void
    {
        $otp = (new Google2FA)->getCurrentOtp($user->two_factor_secret);
        $this->flushSession()->actingAs($user)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $otp])
            ->assertSessionHasNoErrors()->assertRedirect();
        $this->actingAs($user->fresh());
    }

    private function tenant(string $slug, string $status, mixed $created = null): int
    {
        return DB::table('tenants')->insertGetId([
            'slug' => $slug, 'name_bn' => 'দোকান', 'business_type' => 'studio', 'status' => $status,
            'created_at' => $created ?? now(), 'updated_at' => now(),
        ]);
    }

    private function plan(): int
    {
        return DB::table('plans')->insertGetId([
            'code' => 'starter', 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '250.50', 'term_days' => 30,
            'branch_limit' => 2, 'staff_limit' => 2, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function term(int $tenant, int $plan, string $state, mixed $starts, mixed $ends): int
    {
        return DB::table('subscriptions')->insertGetId([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => $state, 'starts_at' => $starts, 'ends_at' => $ends,
            'trial_ends_at' => $state === 'trial' ? $ends : null, 'terms_snapshot' => json_encode(['modules' => ['M02']]),
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function payment(int $tenant, int $term, User $payer, string $amount, string $state, mixed $paidAt): void
    {
        DB::table('subscription_payments')->insert([
            'tenant_id' => $tenant, 'subscription_id' => $term, 'submitted_by' => $payer->id, 'provider' => 'manual',
            'submitted_ref' => 'ref-'.$term, 'amount' => $amount, 'state' => $state, 'paid_at' => $paidAt,
            'idempotency_key' => 'key-'.$term, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }
}
