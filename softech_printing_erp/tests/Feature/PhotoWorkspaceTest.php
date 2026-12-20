<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class PhotoWorkspaceTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_guest_can_open_the_local_photo_editor_in_both_languages(): void
    {
        $this->withoutVite();
        $url = route('photo.free');
        $this->get(route('home'))->assertSee($url);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->component('PhotoWorkspace', shouldExist: false)->where('locale', 'bn')->where('shop', null)->where('printSheets', false));
        $this->withCookie('app_locale', 'en')->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->where('locale', 'en')->where('printSheets', false));
        $this->post($url)->assertMethodNotAllowed();
        $this->get(route('photo.studio'))->assertRedirect(route('login'));
    }

    public function test_studio_requires_a_selected_branch_and_an_effective_m03_term(): void
    {
        $this->withoutVite();
        [, $tenant, $branch] = $this->shop('photo-shop', ['M02']);
        $url = route('photo.studio');
        $this->get($url)->assertNotFound();
        $this->withSession(['workspace_branch' => $branch])->get($url)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('photoStudioUrl', null));

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M03']])]);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->component('PhotoWorkspace', shouldExist: false)->where('shop.name_bn', 'পরীক্ষার দোকান')->where('printSheets', true));
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('photoStudioUrl', $url));
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()]);
        $this->get($url)->assertForbidden();
    }

    public function test_studio_checks_role_and_membership_in_the_selected_tenant(): void
    {
        $this->withoutVite();
        [, $tenant, $branch] = $this->shop('operator-photo', ['M03']);
        [, $other, $foreignBranch] = $this->shop('foreign-photo', ['M03']);
        $staff = User::factory()->create();
        $this->employee($staff, $tenant, $branch, 'operator');
        $this->employee($staff, $other, $foreignBranch, 'cashier');
        $url = route('photo.studio');
        $this->actingAs($staff)->withSession(['workspace_branch' => $branch])->get($url)->assertOk();
        $this->withSession(['workspace_branch' => $foreignBranch])->get($url)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('photoStudioUrl', null));
        DB::table('memberships')->where('tenant_id', $tenant)->where('user_id', $staff->id)->update(['status' => 'suspended']);
        $this->withSession(['workspace_branch' => $branch])->get($url)->assertNotFound();
    }

    /** @return array{User, int, int} */
    private function shop(string $slug, array $modules): array
    {
        $owner = User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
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

        return [$owner, $tenant, $branch];
    }

    private function employee(User $user, int $tenant, int $branch, string $role): void
    {
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'user_id' => $user->id, 'branch_id' => $branch, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);
    }
}
