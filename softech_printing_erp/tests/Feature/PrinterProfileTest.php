<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class PrinterProfileTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_profiles_save_branch_defaults_and_keep_their_history_through_archive_and_restore(): void
    {
        [, $tenant, $branch] = $this->shop('printer-profile');
        $index = route('printers.index');
        $archive = route('printers.index', ['archived' => '1']);
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.printers', $index));
        $this->get(route('printers.create'))->assertInertia(fn (AssertableInertia $page) => $page->component('PrinterProfileForm')
            ->where('paperSizes.document', ['A4', 'A3', 'A5'])->where('paperSizes.photo.0', '4R'));
        $input = [...$this->profile($branch), 'paper_sizes' => ['A5', 'A4'], 'default_paper' => 'A5', 'copies' => '১২'];
        $this->post(route('printers.store'), $input)->assertSessionHasNoErrors()->assertRedirect($index);
        $id = DB::table('equipment')->value('id');
        $this->assertDatabaseHas('equipment', ['id' => $id, 'tenant_id' => $tenant, 'branch_id' => $branch, 'type' => 'printer', 'code' => 'FRONT-DESK']);
        $this->get($index)->assertInertia(fn (AssertableInertia $page) => $page->component('PrinterProfiles')
            ->has('profiles.data', 1)->where('profiles.data.0.paper_sizes', ['A4', 'A5'])->where('profiles.data.0.default_paper', 'A5')
            ->where('profiles.data.0.copies', 12)->where('profiles.data.0.kind', 'document'));
        $this->get(route('printers.edit', $id))->assertInertia(fn (AssertableInertia $page) => $page->where('profile.version', 1)->where('profile.color_mode', 'grayscale'));

        $update = route('printers.update', $id);
        $this->put($update, [...$input, 'version' => 1])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('equipment', ['id' => $id, 'version' => 1]);
        $photo = [...$input, 'kind' => 'photo', 'paper_sizes' => ['4R', 'A4'], 'default_paper' => '4R', 'color_mode' => 'color', 'version' => 1];
        $this->put($update, $photo)->assertSessionHasNoErrors()->assertRedirect($index);
        $this->put($update, [...$input, 'name' => 'Stale edit', 'version' => 1])->assertSessionHasErrors('profile');
        $this->post(route('printers.state', [$id, 'archive']), ['version' => 1])->assertSessionHasErrors('profile');
        $this->post(route('printers.state', [$id, 'archive']), ['version' => 2])->assertSessionHasNoErrors()->assertRedirect($archive);
        $this->post(route('printers.state', [$id, 'archive']), ['version' => 2])->assertSessionHasNoErrors()->assertRedirect($archive);
        $this->get(route('printers.edit', $id))->assertNotFound();
        $this->get($index)->assertInertia(fn (AssertableInertia $page) => $page->has('profiles.data', 0));
        $this->get($archive)->assertInertia(fn (AssertableInertia $page) => $page->where('profiles.data.0.version', 3)
            ->where('profiles.data.0.default_paper', '4R')->where('profiles.data.0.editUrl', null));
        $this->post(route('printers.state', [$id, 'restore']), ['version' => 3])->assertSessionHasNoErrors()->assertRedirect($index);
        $this->assertDatabaseHas('equipment', ['id' => $id, 'status' => 'active', 'archived_at' => null, 'version' => 4]);
        $this->get($index)->assertInertia(fn (AssertableInertia $page) => $page->where('profiles.data.0.kind', 'photo')->where('profiles.data.0.color_mode', 'color'));
        $this->assertSame(['printer_profile.created', 'printer_profile.updated', 'printer_profile.archived', 'printer_profile.restored'],
            DB::table('audit_logs')->where('subject_type', 'equipment')->orderBy('id')->pluck('event_code')->all());
    }

    public function test_profiles_validate_supported_paper_default_copies_and_thermal_color(): void
    {
        [, , $branch] = $this->shop('printer-validation');
        $post = route('printers.store');
        $thermal = [...$this->profile($branch), 'kind' => 'thermal', 'paper_sizes' => ['58mm'], 'default_paper' => '58mm'];
        $this->post($post, [...$thermal, 'paper_sizes' => ['A4'], 'copies' => '100', 'color_mode' => 'color'])
            ->assertRedirect(route('printers.create'))->assertSessionHasErrors(['paper_sizes.0', 'copies', 'color_mode']);
        $this->post($post, [...$thermal, 'default_paper' => '80mm'])->assertSessionHasErrors(['default_paper' => __('printers.default_not_supported')]);
        $this->post($post, [...$thermal, 'paper_sizes' => ['58mm', '58mm']])->assertSessionHasErrors('paper_sizes.1');
        $this->assertDatabaseCount('equipment', 0);
        $this->post($post, $thermal)->assertSessionHasNoErrors();
        $this->get(route('printers.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('profiles.data.0.kind', 'thermal')
            ->where('profiles.data.0.paper_sizes', ['58mm'])->where('profiles.data.0.color_mode', 'grayscale'));
    }

    public function test_access_is_scoped_to_branch_plan_and_printer_roles(): void
    {
        $index = route('printers.index');
        $store = route('printers.store');
        $this->get($index)->assertRedirect(route('login'));
        [$owner, $tenant, $branch] = $this->shop('printer-roles');
        $this->post($store, $this->profile($branch))->assertSessionHasNoErrors();
        $printer = DB::table('equipment')->value('id');
        $edit = route('printers.edit', $printer);
        $update = route('printers.update', $printer);
        $archive = route('printers.state', [$printer, 'archive']);
        $otherBranch = DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $otherBranch])->get($index)->assertInertia(fn (AssertableInertia $page) => $page->has('profiles.data', 0));
        $this->get($edit)->assertNotFound();
        $this->put($update, [...$this->profile($otherBranch), 'version' => 1])->assertNotFound();
        $this->post($archive, ['version' => 1])->assertNotFound();
        $this->post($store, $this->profile($branch))->assertSessionHasErrors('branch_id');
        $this->post($store, $this->profile($otherBranch))->assertSessionHasErrors('code');

        [, , $anotherShopBranch] = $this->shop('printer-other-shop');
        $this->get($edit)->assertNotFound();
        $this->post($store, $this->profile($anotherShopBranch))->assertSessionHasNoErrors();

        $operator = $this->staff($tenant, $branch, 'operator');
        $this->actingAs($operator)->withSession(['workspace_branch' => $branch]);
        $this->get($index)->assertInertia(fn (AssertableInertia $page) => $page->where('createUrl', null)
            ->where('profiles.data.0.editUrl', null)->where('profiles.data.0.stateUrl', null));
        $this->get($edit)->assertForbidden();
        $this->put($update, [...$this->profile($branch), 'version' => 1])->assertForbidden();
        $this->post($archive, ['version' => 1])->assertForbidden();

        $manager = $this->staff($tenant, $branch, 'manager');
        $this->actingAs($manager)->put($update, [...$this->profile($branch), 'copies' => '2', 'version' => 1])->assertSessionHasNoErrors();
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M13']])]);
        $this->actingAs($owner)->get($index)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.printers', null));
        $this->assertDatabaseCount('equipment', 2);
    }

    public function test_equipment_cannot_reference_a_branch_in_another_tenant(): void
    {
        [, $tenant] = $this->shop('printer-fk-owner');
        [, , $foreignBranch] = $this->shop('printer-fk-foreign');

        $this->expectException(QueryException::class);
        DB::table('equipment')->insert([
            'tenant_id' => $tenant, 'branch_id' => $foreignBranch, 'name' => 'Foreign printer', 'code' => 'FOREIGN',
            'type' => 'printer', 'status' => 'active',
        ]);
    }

    private function profile(int $branch): array
    {
        return [
            'branch_id' => $branch, 'code' => 'front-desk', 'name' => 'কাউন্টার প্রিন্টার',
            'kind' => 'document', 'paper_sizes' => ['A4'], 'default_paper' => 'A4', 'copies' => '1', 'color_mode' => 'grayscale',
        ];
    }

    /** @return array{User, int, int} */
    private function shop(string $slug): array
    {
        $owner = User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertSessionHasNoErrors();
        $tenant = DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = DB::table('branches')->where('tenant_id', $tenant)->value('id');
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00', 'term_days' => 30, 'branch_limit' => 2,
            'staff_limit' => 3, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(3),
            'terms_snapshot' => json_encode(['modules' => ['M14']]), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $branch]);

        return [$owner, $tenant, $branch];
    }

    private function staff(int $tenant, int $branch, string $role): User
    {
        $user = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $user->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);

        return $user;
    }
}
