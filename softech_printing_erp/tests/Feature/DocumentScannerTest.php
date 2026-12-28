<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class DocumentScannerTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_guest_can_open_the_scanner_without_a_server_upload_route(): void
    {
        $this->withoutVite();
        $url = route('scanner.free');
        $this->get(route('home'))->assertSee($url);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->component('DocumentScanner', shouldExist: false)->where('locale', 'bn')->where('shop', null)
            ->where('ocrBase', asset('ocr')));
        $this->withCookie('app_locale', 'en')->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->where('locale', 'en')->where('shop', null));
        $this->post($url)->assertMethodNotAllowed();
        $this->get(route('scanner.studio'))->assertRedirect(route('login'));
    }

    public function test_scanner_workspace_requires_a_current_m05_entitlement_and_selected_branch(): void
    {
        $this->withoutVite();
        [$tenant, $branch] = $this->shop('document-shop', ['M04']);
        $url = route('scanner.studio');
        $this->get($url)->assertNotFound();
        $this->withSession(['workspace_branch' => $branch])->get($url)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shopMenu.urls.scanner', null)->where('shopMenu.urls.idCopy', route('id-copy.studio')));

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M05']])]);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->component('DocumentScanner', shouldExist: false)->where('shop.name_bn', 'পরীক্ষার দোকান'));
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shopMenu.urls.scanner', $url)->where('shopMenu.urls.idCopy', null));
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()]);
        $this->get($url)->assertForbidden();
    }

    public function test_the_document_role_is_tenant_scoped_and_suspension_removes_access(): void
    {
        $this->withoutVite();
        [$tenant, $branch] = $this->shop('scanner-operator', ['M05']);
        [$other, $otherBranch] = $this->shop('scanner-cashier', ['M05']);
        $staff = User::factory()->create();
        $this->assign($staff, $tenant, $branch, 'operator');
        $this->assign($staff, $other, $otherBranch, 'cashier');
        $url = route('scanner.studio');
        $this->actingAs($staff)->withSession(['workspace_branch' => $branch])->get($url)->assertOk();
        $this->withSession(['workspace_branch' => $otherBranch])->get($url)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.scanner', null));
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

    private function assign(User $user, int $tenant, int $branch, string $role): void
    {
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'user_id' => $user->id, 'branch_id' => $branch, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);
    }
}
