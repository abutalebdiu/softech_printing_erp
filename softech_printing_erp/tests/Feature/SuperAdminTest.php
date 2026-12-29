<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class SuperAdminTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_one_grant_opens_the_whole_platform_and_lets_the_owner_decide_for_their_own_shop(): void
    {
        $this->withoutVite();
        config(['security.platform_two_factor' => false]);
        [$owner, $tenant] = $this->shopWithPendingPayment();
        $payment = DB::table('subscription_payments')->value('id');
        $approve = fn () => $this->post(route('admin.billing.approve', $payment), ['confirmed_amount' => '250.50', 'verified' => true]);

        $this->artisan('platform:billing-review', ['action' => 'grant', 'email' => $owner->email])->assertSuccessful();
        $this->actingAs($owner->fresh())->get(route('admin.billing.index'))
            ->assertInertia(fn (AssertableInertia $page) => $page->component('PlatformBilling', shouldExist: false)->has('payments.data', 0));
        $approve()->assertForbidden();

        $this->artisan('platform:super-admin', ['action' => 'grant', 'email' => $owner->email])->assertSuccessful();
        $this->actingAs($owner->fresh());
        foreach (['admin.shops.index', 'admin.plans.index', 'admin.pages.index', 'admin.support.index'] as $route) {
            $this->get(route($route))->assertOk();
        }
        $this->get(route('admin.billing.index'))->assertInertia(fn (AssertableInertia $page) => $page->has('payments.data', 1));
        $approve()->assertRedirect(route('admin.billing.index'));
        $this->assertDatabaseHas('subscription_payments', ['id' => $payment, 'state' => 'paid']);

        $this->get(route('admin.shops.show', 'own-shop'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shop.insider', false)->where('shop.actions.0.name', 'suspend'));
        $this->post(route('admin.shops.state', ['own-shop', 'suspend']), ['reason' => 'মালিক নিজে বন্ধ করলেন'])->assertSessionHasNoErrors()->assertRedirect();
        $this->assertDatabaseHas('tenants', ['id' => $tenant, 'status' => 'suspended']);
    }

    public function test_revoking_the_super_admin_brings_the_own_shop_rules_back(): void
    {
        $user = User::factory()->create();

        $this->artisan('platform:super-admin', ['action' => 'grant', 'email' => $user->email])->assertSuccessful();
        $this->assertTrue($user->fresh()->isSuperAdmin());
        $this->assertTrue($user->fresh()->canReviewBilling());

        $this->artisan('platform:super-admin', ['action' => 'revoke', 'email' => $user->email])->assertSuccessful();
        $this->assertFalse($user->fresh()->canAccessPlatform());
        $this->assertDatabaseHas('audit_logs', ['event_code' => 'platform.super_admin.revoked', 'subject_ref' => (string) $user->id]);
    }

    /** @return array{User, int} */
    private function shopWithPendingPayment(): array
    {
        $owner = User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'slug' => 'own-shop', 'name_bn' => 'নিজের দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertRedirect();
        $tenant = DB::table('tenants')->where('slug', 'own-shop')->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $this->withSession(['workspace_branch' => DB::table('branches')->where('tenant_id', $tenant)->value('id')]);
        DB::table('plans')->insert([
            'code' => 'starter', 'name_bn' => 'পরীক্ষার প্ল্যান', 'name_en' => 'Test plan', 'price' => '250.50', 'term_days' => 30,
            'trial_days' => 0, 'branch_limit' => 1, 'staff_limit' => 4, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->post(route('subscription.billing.submit', 'own-shop'), [
            'plan_code' => 'starter', 'wallet' => 'bkash', 'sender_number' => '01700000000', 'reference' => 'OWN-1',
            'expected_amount' => '250.50', 'idempotency_key' => Str::uuid()->toString(),
        ])->assertSessionHasNoErrors();

        return [$owner, $tenant];
    }
}
