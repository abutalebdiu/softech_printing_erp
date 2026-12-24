<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

/**
 * FR-20-10, 20-11 and 20-13. The conversions themselves run in the browser and are tested in
 * resources/js/bangla/bangla.test.ts. These tests cover who can open the page.
 */
class BanglaToolsTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_the_tools_are_free_for_guests_in_both_languages_and_listed_on_the_public_site(): void
    {
        $url = route('bangla.free');
        $this->get(route('home'))->assertSee($url);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->component('BanglaTools', shouldExist: false)->where('locale', 'bn')->where('shop', null));
        $this->withCookie('app_locale', 'en')->get($url)->assertInertia(fn (AssertableInertia $page) => $page->where('locale', 'en')->where('shop', null));
        $this->post($url)->assertMethodNotAllowed();
        $this->get(route('site.sitemap'))->assertSee($url, false);
        $this->get(route('bangla.studio'))->assertRedirect(route('login'));
    }

    public function test_the_studio_page_needs_a_branch_and_a_running_m20_term(): void
    {
        [$tenant, $branch] = $this->shop('bangla-shop', ['M04']);
        $studio = route('bangla.studio');
        $this->get($studio)->assertNotFound();
        $this->withSession(['workspace_branch' => $branch])->get($studio)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.banglaTools', null));

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M20']])]);
        $this->get($studio)->assertInertia(fn (AssertableInertia $page) => $page
            ->component('BanglaTools', shouldExist: false)->where('shop.name_bn', 'পরীক্ষার দোকান'));
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.banglaTools', $studio));

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()]);
        $this->get($studio)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.banglaTools', null));
    }

    public function test_a_role_without_document_tools_and_a_role_of_another_shop_cannot_open_it(): void
    {
        [$tenant, $branch] = $this->shop('bangla-operator', ['M20']);
        [$other, $otherBranch] = $this->shop('bangla-cashier', ['M20']);
        $staff = User::factory()->create();
        $this->addStaff($staff, $tenant, $branch, 'operator');
        $this->addStaff($staff, $other, $otherBranch, 'cashier');
        $studio = route('bangla.studio');

        $this->actingAs($staff)->withSession(['workspace_branch' => $branch])->get($studio)->assertOk();
        $this->withSession(['workspace_branch' => $otherBranch])->get($studio)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.banglaTools', null));
        DB::table('memberships')->where('tenant_id', $tenant)->where('user_id', $staff->id)->update(['status' => 'suspended']);
        $this->withSession(['workspace_branch' => $branch])->get($studio)->assertNotFound();
    }

    /** @return array{int, int} */
    private function shop(string $slug, array $modules): array
    {
        $this->actingAs(User::factory()->create())->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertRedirect();
        $tenant = DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = DB::table('branches')->where('tenant_id', $tenant)->value('id');
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00', 'term_days' => 30,
            'branch_limit' => 1, 'staff_limit' => 2, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDay(),
            'terms_snapshot' => json_encode(['modules' => $modules]), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return [$tenant, $branch];
    }

    private function addStaff(User $user, int $tenant, int $branch, string $role): void
    {
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'user_id' => $user->id, 'branch_id' => $branch, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);
    }
}
