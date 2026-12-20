<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use RuntimeException;
use Tests\TestCase;

class ShopOnboardingTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_only_verified_active_accounts_can_register_a_shop(): void
    {
        $data = $this->registration();

        $this->post(route('shops.register'), $data)->assertRedirect(route('login'));

        $this->actingAs(User::factory()->unverified()->create())
            ->post(route('shops.register'), $data)->assertRedirect(route('verification.notice'));

        $this->actingAs(User::factory()->create(['status' => 'suspended']))
            ->post(route('shops.register'), $data)->assertForbidden();

        $this->assertDatabaseCount('tenants', 0);
    }

    public function test_registration_creates_a_pending_shop_its_owner_role_and_a_safe_audit_entry(): void
    {
        $this->withoutVite();
        $owner = User::factory()->create();
        $this->actingAs($owner)->get(route('shops.register'))
            ->assertInertia(fn (AssertableInertia $page) => $page->component('ShopRegistration', shouldExist: false)
                ->where('shop', null)->has('businessTypes', 4));

        setPermissionsTeamId(987);

        try {
            $this->post(route('shops.register'), [
                ...$this->registration('DEMO-Shop'),
                'status' => 'active',
                'role' => 'platform_admin',
                'tenant_id' => 999,
                'verified_at' => now()->toDateTimeString(),
            ])->assertRedirect(route('shops.registration.show', 'demo-shop'));

            $this->assertSame(987, getPermissionsTeamId());

            $shop = DB::table('tenants')->where('slug', 'demo-shop')->firstOrFail();
            $branch = DB::table('branches')->where('tenant_id', $shop->id)->firstOrFail();
            $membership = DB::table('memberships')->where('tenant_id', $shop->id)->firstOrFail();
            $audit = DB::table('audit_logs')->where('tenant_id', $shop->id)->firstOrFail();

            $this->assertDatabaseHas('tenants', ['id' => $shop->id, 'status' => 'pending', 'verified_at' => null]);
            $this->assertDatabaseHas('branches', ['id' => $branch->id, 'code' => 'MAIN', 'name_bn' => 'প্রধান শাখা']);
            $this->assertDatabaseHas('memberships', ['id' => $membership->id, 'user_id' => $owner->id, 'all_branches' => true, 'branch_id' => null, 'status' => 'active']);
            $this->assertDatabaseHas('roles', ['tenant_id' => $shop->id, 'name' => 'owner', 'guard_name' => 'web']);
            $this->assertDatabaseMissing('roles', ['name' => 'platform_admin']);
            $this->assertDatabaseHas('audit_logs', ['id' => $audit->id, 'event_code' => 'tenant.registered', 'user_id' => $owner->id, 'subject_ref' => (string) $shop->id]);
            $this->assertTrue(Str::isUuid($audit->request_id));
            $this->assertEquals([
                'status' => 'pending',
                'branch_id' => $branch->id,
                'membership_id' => $membership->id,
                'role' => 'owner',
            ], json_decode($audit->changes, true, flags: JSON_THROW_ON_ERROR));

            setPermissionsTeamId($shop->id);
            $this->assertTrue($owner->unsetRelation('roles')->hasRole('owner', 'web'));
            setPermissionsTeamId(987);
            $this->assertFalse($owner->unsetRelation('roles')->hasRole('owner', 'web'));

            $this->get(route('shops.registration.show', 'demo-shop'))->assertInertia(fn (AssertableInertia $page) => $page
                ->component('ShopRegistration', shouldExist: false)->where('shop.status', 'pending')->where('shop.branch_bn', 'প্রধান শাখা'));
            $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->has('branches', 0));
        } finally {
            setPermissionsTeamId(null);
            $owner->unsetRelation('roles')->unsetRelation('permissions');
        }
    }

    public function test_owner_role_in_one_shop_does_not_expose_other_shop_registrations(): void
    {
        $this->withoutVite();
        $owner = User::factory()->create();
        $otherOwner = User::factory()->create();

        $this->actingAs($owner)->post(route('shops.register'), $this->registration('my-shop'))->assertRedirect();
        $this->actingAs($otherOwner)->post(route('shops.register'), $this->registration('other-shop'))->assertRedirect();

        $otherShopId = DB::table('tenants')->where('slug', 'other-shop')->value('id');
        DB::table('memberships')->insert([
            'tenant_id' => $otherShopId,
            'user_id' => $owner->getKey(),
            'all_branches' => true,
            'status' => 'active',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->actingAs($owner)->get(route('shops.registration.show', 'other-shop'))->assertNotFound();
        $this->get(route('shops.register'))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('pendingShops', 1)->where('pendingShops.0.url', route('shops.registration.show', 'my-shop')));
    }

    public function test_repeating_a_registration_does_not_create_duplicate_records(): void
    {
        $actor = User::factory()->create();

        $this->actingAs($actor)->post(route('shops.register'), $this->registration())->assertRedirect();
        $this->from(route('shops.register'))->post(route('shops.register'), $this->registration('DEMO-Shop'))
            ->assertRedirect(route('shops.register'))->assertSessionHasErrors('slug');
        $this->from(route('shops.register'))->post(route('shops.register'), [
            ...$this->registration('invalid--slug'),
            'business_type' => 'unsupported',
        ])->assertRedirect(route('shops.register'))->assertSessionHasErrors(['slug', 'business_type']);

        $this->assertDatabaseCount('tenants', 1);
        $this->assertDatabaseCount('branches', 1);
        $this->assertDatabaseCount('memberships', 1);
        $this->assertDatabaseCount('model_has_roles', 1);
        $this->assertDatabaseCount('audit_logs', 1);
    }

    public function test_registration_rolls_back_when_audit_recording_fails(): void
    {
        $actor = User::factory()->create();
        DB::listen(function (QueryExecuted $query): void {
            if (preg_match('/^insert into ["`]?audit_logs\b/i', $query->sql)) {
                throw new RuntimeException('Audit write failed');
            }
        });

        $this->actingAs($actor)->post(route('shops.register'), $this->registration())->assertServerError();

        $this->assertDatabaseCount('tenants', 0);
        $this->assertDatabaseCount('branches', 0);
        $this->assertDatabaseCount('memberships', 0);
        $this->assertDatabaseCount('roles', 0);
        $this->assertDatabaseCount('model_has_roles', 0);
        $this->assertDatabaseCount('audit_logs', 0);
        $this->assertNull(getPermissionsTeamId());
    }

    /** @return array<string, string> */
    private function registration(string $slug = 'demo-shop'): array
    {
        return [
            'slug' => $slug,
            'name_bn' => 'নমুনা দোকান',
            'name_en' => 'Demo Shop',
            'business_type' => 'studio',
            'branch_name_bn' => 'প্রধান শাখা',
            'branch_name_en' => 'Main Branch',
        ];
    }
}
