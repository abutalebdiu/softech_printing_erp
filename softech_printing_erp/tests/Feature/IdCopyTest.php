<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class IdCopyTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_public_id_layout_opens_in_both_languages_without_an_upload_endpoint(): void
    {
        $this->withoutVite();
        $url = route('id-copy.free');
        $this->get(route('home'))->assertSee($url);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->component('IdCopy', shouldExist: false)->where('locale', 'bn')->where('shop', null));
        $this->withCookie('app_locale', 'en')->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->where('locale', 'en')->where('shop', null));
        $this->post($url)->assertMethodNotAllowed();
        $this->get(route('id-copy.studio'))->assertRedirect(route('login'));
    }

    public function test_studio_requires_an_accessible_branch_and_an_effective_m04_subscription(): void
    {
        $this->withoutVite();
        [$tenant, $branch] = $this->shop('id-copy-shop', ['M03']);
        $studio = route('id-copy.studio');
        $this->get($studio)->assertNotFound();
        $this->withSession(['workspace_branch' => $branch])->get($studio)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shopMenu.urls.idCopy', null)->where('shopMenu.urls.photoStudio', route('photo.studio')));

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M04']])]);
        $this->get($studio)->assertInertia(fn (AssertableInertia $page) => $page
            ->component('IdCopy', shouldExist: false)->where('shop.name_bn', 'পরীক্ষার দোকান'));
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shopMenu.urls.idCopy', $studio)->where('shopMenu.urls.photoStudio', null));
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()]);
        $this->get($studio)->assertForbidden();
    }

    public function test_a_document_role_in_one_tenant_cannot_unlock_the_other_tenant(): void
    {
        $this->withoutVite();
        [$tenant, $branch] = $this->shop('id-operator', ['M04']);
        [$other, $otherBranch] = $this->shop('id-cashier', ['M04']);
        $staff = User::factory()->create();
        $this->addStaff($staff, $tenant, $branch, 'operator');
        $this->addStaff($staff, $other, $otherBranch, 'cashier');
        $url = route('id-copy.studio');
        $this->actingAs($staff)->withSession(['workspace_branch' => $branch])->get($url)->assertOk();
        $this->withSession(['workspace_branch' => $otherBranch])->get($url)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.idCopy', null));
        DB::table('memberships')->where('tenant_id', $tenant)->where('user_id', $staff->id)->update(['status' => 'suspended']);
        $this->withSession(['workspace_branch' => $branch])->get($url)->assertNotFound();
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
