<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class SignatureResizeTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_signature_editor_is_available_locally_to_guests_in_both_languages(): void
    {
        $this->withoutVite();
        $url = route('signature-resize.free');
        $this->get(route('home'))->assertSee($url);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->component('SignatureResize', shouldExist: false)->where('locale', 'bn')->where('shop', null));
        $this->withCookie('app_locale', 'en')->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->where('locale', 'en')->where('shop', null));
        $this->post($url)->assertMethodNotAllowed();
        $this->get(route('signature-resize.studio'))->assertRedirect(route('login'));
    }

    public function test_studio_requires_a_selected_branch_and_an_effective_m18_term(): void
    {
        $this->withoutVite();
        [$tenant, $branch] = $this->shop('signature-shop', ['M04']);
        $studio = route('signature-resize.studio');
        $this->get($studio)->assertNotFound();
        $this->withSession(['workspace_branch' => $branch])->get($studio)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shopMenu.urls.idCopy', route('id-copy.studio'))->where('shopMenu.urls.signatureResize', null));

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M18']])]);
        $this->get($studio)->assertInertia(fn (AssertableInertia $page) => $page
            ->component('SignatureResize', shouldExist: false)->where('shop.name_bn', 'পরীক্ষার দোকান'));
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shopMenu.urls.idCopy', null)->where('shopMenu.urls.signatureResize', $studio));
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()]);
        $this->get($studio)->assertForbidden();
    }

    public function test_an_operator_role_does_not_carry_over_to_another_shop(): void
    {
        $this->withoutVite();
        [$tenant, $branch] = $this->shop('signature-operator', ['M18']);
        [$other, $otherBranch] = $this->shop('signature-cashier', ['M18']);
        $staff = User::factory()->create();
        $this->addStaff($staff, $tenant, $branch, 'operator');
        $this->addStaff($staff, $other, $otherBranch, 'cashier');
        $studio = route('signature-resize.studio');
        $this->actingAs($staff)->withSession(['workspace_branch' => $branch])->get($studio)->assertOk();
        $this->withSession(['workspace_branch' => $otherBranch])->get($studio)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.signatureResize', null));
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
