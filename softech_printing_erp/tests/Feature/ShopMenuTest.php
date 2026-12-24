<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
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

    public function test_guests_unverified_people_and_platform_pages_get_no_shop_menu(): void
    {
        $this->get(route('login'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu', null));

        $this->actingAs(User::factory()->unverified()->create());
        $this->get(route('verification.notice'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu', null));

        $reviewer = User::factory()->create(['platform_shop_reviewer' => true]);
        $this->actingAs($reviewer)->withSession(['platform_two_factor_confirmed_at' => now()->timestamp]);
        $this->get(route('admin.two-factor.show'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu', null));
    }

    public function test_a_signed_in_owner_on_a_public_free_tool_page_gets_the_public_page_and_no_shop_menu(): void
    {
        [$owner, , $branch] = $this->shop('public-menu', ['M02', 'M03']);
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);

        $this->get(route('photo.free'))->assertOk()->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu', null));
        $this->get(route('photo.studio'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.photoStudio', route('photo.studio')));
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
