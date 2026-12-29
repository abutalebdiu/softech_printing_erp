<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class ShopMenuTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_every_shop_page_carries_the_menu_for_the_selected_shop_and_branch(): void
    {
        [$owner, , $branch] = $this->shop('menu-shop', ['M02', 'M12', 'M13']);
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);

        foreach ([route('dashboard'), route('customers.index'), route('invoices.index'), route('manage.branches.index', 'menu-shop'), route('subscription.show')] as $url) {
            $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
                ->where('shopMenu.heading.bn', 'পরীক্ষার দোকান · প্রধান শাখা')
                ->where('shopMenu.heading.en', 'Test shop · Main branch')
                ->where('shopMenu.urls.today', route('dashboard'))
                ->where('shopMenu.urls.customers', route('customers.index'))
                ->where('shopMenu.urls.invoices', route('invoices.index'))
                ->where('shopMenu.urls.subscription', route('subscription.show'))
                ->where('shopMenu.urls.platformHome', null));
        }
    }

    public function test_every_page_links_to_the_public_help_page_in_the_persons_language(): void
    {
        [$owner, , $branch] = $this->shop('help-shop', ['M02']);
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);

        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('links.help', route('site.help', 'bn')));
        $owner->forceFill(['locale' => 'en'])->save();
        $this->actingAs($owner->fresh())->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('links.help', route('site.help', 'en')));
        $this->get(route('site.help', 'bn'))->assertOk();
    }

    public function test_a_cashier_gets_only_the_links_the_role_allows(): void
    {
        [, $tenant, $branch] = $this->shop('cashier-menu', ['M02', 'M12', 'M13']);
        $cashier = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'user_id' => $cashier->id, 'branch_id' => $branch, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($cashier, $tenant, 'cashier');
        $this->actingAs($cashier)->withSession(['workspace_branch' => $branch]);

        $this->get(route('invoices.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shopMenu.urls.invoices', route('invoices.index'))
            ->where('shopMenu.urls.counter', route('invoices.counter'))
            ->where('shopMenu.urls.expenses', null)
            ->where('shopMenu.urls.shopSettings', null)
            ->where('shopMenu.urls.subscription', null)
            ->where('shopMenu.urls.support', null)
            ->where('shopMenu.urls.catalog', null));
    }

    public function test_a_plan_without_a_module_hides_its_link_from_the_menu(): void
    {
        [$owner, , $branch] = $this->shop('plain-menu', ['M02']);
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);

        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shopMenu.urls.customers', null)->where('shopMenu.urls.invoices', null)->where('shopMenu.urls.management', route('manage.branches.index', 'plain-menu')));
    }

    public function test_a_signed_in_person_without_a_shop_still_gets_a_menu_with_sign_out_pages_only(): void
    {
        $this->actingAs(User::factory()->create());

        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shopMenu.heading', null)->where('shopMenu.urls.today', route('dashboard'))->where('shopMenu.urls.newShop', route('shops.register'))
            ->where('shopMenu.urls.jobs', null)->where('shopMenu.urls.invoices', null)->where('shopMenu.urls.management', null));
    }

    public function test_guests_unverified_people_and_the_two_step_check_get_no_menu(): void
    {
        $this->get(route('login'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu', null));

        $this->actingAs(User::factory()->unverified()->create());
        $this->get(route('verification.notice'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu', null));

        $reviewer = User::factory()->create(['platform_shop_reviewer' => true]);
        $this->actingAs($reviewer)->withSession(['platform_two_factor_confirmed_at' => now()->timestamp]);
        $this->get(route('admin.two-factor.show'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu', null));
    }

    public function test_platform_pages_carry_the_same_menu_with_every_page_the_person_may_open(): void
    {
        [$owner, , $branch] = $this->shop('platform-menu', ['M02']);
        $secret = (new Google2FA)->generateSecretKey();
        $owner->forceFill(['platform_shop_reviewer' => true, 'platform_plan_manager' => true, 'platform_billing_reviewer' => true, 'two_factor_secret' => $secret])->save();
        $this->secondStep($owner, $secret);
        $this->withSession(['workspace_branch' => $branch]);

        foreach ([route('admin.home'), route('admin.shops.index'), route('admin.plans.index'), route('dashboard')] as $url) {
            $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
                ->where('shopMenu.urls.today', route('dashboard'))
                ->where('shopMenu.urls.platformHome', route('admin.home'))
                ->where('shopMenu.urls.platformShops', route('admin.shops.index'))
                ->where('shopMenu.urls.platformCustomers', route('admin.customers.index'))
                ->where('shopMenu.urls.platformVoterSlips', route('admin.voter-slips.index'))
                ->where('shopMenu.urls.platformSupport', route('admin.support.index'))
                ->where('shopMenu.urls.platformPlans', route('admin.plans.index'))
                ->where('shopMenu.urls.platformCoupons', route('admin.coupons.index'))
                ->where('shopMenu.urls.platformPages', route('admin.pages.index'))
                ->where('shopMenu.urls.platformBilling', route('admin.billing.index')));
        }
    }

    public function test_the_menu_lists_only_the_platform_pages_the_persons_job_opens(): void
    {
        $secret = (new Google2FA)->generateSecretKey();
        $manager = User::factory()->create(['platform_plan_manager' => true, 'two_factor_secret' => $secret]);
        $this->secondStep($manager, $secret);

        $this->get(route('admin.plans.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shopMenu.urls.platformPlans', route('admin.plans.index'))
            ->where('shopMenu.urls.platformShops', null)
            ->where('shopMenu.urls.platformSupport', null)
            ->where('shopMenu.urls.platformBilling', null));
    }

    public function test_an_account_that_only_runs_the_platform_starts_on_the_platforms_dashboard(): void
    {
        $secret = (new Google2FA)->generateSecretKey();
        $reviewer = User::factory()->create(['platform_shop_reviewer' => true, 'two_factor_secret' => $secret]);

        $this->actingAs($reviewer)->get(route('dashboard'))->assertRedirect(route('admin.home'));
        $this->secondStep($reviewer, $secret);
        $this->get(route('admin.home'))->assertOk()->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shopMenu.heading', null)
            ->where('shopMenu.urls.today', null)
            ->where('shopMenu.urls.newShop', route('shops.register'))
            ->where('shopMenu.urls.platformShops', route('admin.shops.index')));
    }

    public function test_a_signed_in_owner_on_a_public_free_tool_page_gets_the_public_page_and_no_shop_menu(): void
    {
        [$owner, , $branch] = $this->shop('public-menu', ['M02', 'M03']);
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);

        $this->get(route('photo.free'))->assertOk()->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu', null));
        $this->get(route('photo.studio'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.photoStudio', route('photo.studio')));
    }

    private function secondStep(User $user, string $secret): void
    {
        $this->actingAs($user)->post(route('admin.two-factor.confirm'), ['authenticator_code' => (new Google2FA)->getCurrentOtp($secret)])
            ->assertSessionHasNoErrors()->assertRedirect();
        $this->actingAs($user->fresh());
    }

    /**
     * @param  list<string>  $modules
     * @return array{0: User, 1: int, 2: int}
     */
    private function shop(string $slug, array $modules): array
    {
        $owner = User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'name_en' => 'Test shop', 'business_type' => 'studio',
            'branch_name_bn' => 'প্রধান শাখা', 'branch_name_en' => 'Main branch',
        ])->assertRedirect();
        $tenant = DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = DB::table('branches')->where('tenant_id', $tenant)->value('id');
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00',
            'term_days' => 30, 'branch_limit' => 10, 'staff_limit' => 10, 'storage_bytes' => 0,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active',
            'starts_at' => now()->subDay(), 'ends_at' => now()->addDay(), 'created_at' => now(), 'updated_at' => now(),
            'terms_snapshot' => json_encode(['modules' => $modules, 'staff_limit' => 4, 'branch_limit' => 2]),
        ]);

        return [$owner, $tenant, $branch];
    }
}
