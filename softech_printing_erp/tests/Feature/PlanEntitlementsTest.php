<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use RuntimeException;
use Tests\TestCase;

class PlanEntitlementsTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_publishing_a_plan_requires_its_own_capability_and_second_factor(): void
    {
        $this->withoutVite();
        $reviewer = User::factory()->create(['platform_shop_reviewer' => true]);
        [$manager, $code] = $this->manager();

        $this->actingAs($reviewer)->get(route('admin.plans.index'))->assertForbidden();
        $this->actingAs($manager)->get(route('admin.shops.index'))->assertForbidden();
        $this->post(route('admin.plans.store'), $this->planInput())->assertRedirect(route('admin.two-factor.show'));

        $this->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])->assertRedirect(route('admin.plans.index'));
        $this->actingAs($manager->fresh());
        $this->post(route('admin.plans.store'), $this->planInput())->assertRedirect(route('admin.plans.index'));

        $plan = DB::table('plans')->where('code', 'starter')->firstOrFail();
        $this->assertDatabaseHas('plans', ['id' => $plan->id, 'price' => '199.50', 'trial_days' => 14, 'status' => 'active']);
        $this->assertDatabaseHas('plan_modules', ['plan_id' => $plan->id, 'module_code' => 'M02']);
        $this->assertDatabaseHas('audit_logs', ['tenant_id' => null, 'user_id' => $manager->id, 'event_code' => 'plan.published']);
        $this->get(route('admin.plans.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('PlatformPlans', shouldExist: false)->where('plans.data.0.modules', ['M02', 'M03'])
            ->where('moduleNames.M02.soon', false)->where('moduleNames.M27.soon', true));

        $this->from(route('admin.plans.index'))->post(route('admin.plans.store'), $this->planInput('STARTER'))
            ->assertSessionHasErrors('code');
        $this->post(route('admin.plans.store'), [...$this->planInput('restricted'), 'modules' => ['M09']])
            ->assertSessionHasErrors('modules.0');
        $this->post(route('admin.plans.store'), [...$this->planInput('unbuilt'), 'modules' => ['M27']])
            ->assertSessionHasErrors('modules.0');
        $this->assertDatabaseCount('plans', 1);
    }

    public function test_owner_can_start_one_audited_trial_and_retirement_preserves_its_snapshot(): void
    {
        $this->withoutVite();
        [$owner, $tenant, $branch] = $this->shop('my-shop');
        $this->publishedPlan();
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->get(route('subscription.show'))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('ShopSubscription', shouldExist: false)->where('trialAvailable', true)->has('plans.data', 1));

        $this->post(route('subscription.trial', 'my-shop'), ['plan_code' => 'starter', 'tenant_id' => 999])
            ->assertRedirect(route('subscription.show'));
        $this->post(route('subscription.trial', 'my-shop'), ['plan_code' => 'starter'])
            ->assertRedirect(route('subscription.show'));

        $this->assertDatabaseHas('subscriptions', ['tenant_id' => $tenant, 'state' => 'trial', 'auto_renew' => false]);
        $this->assertDatabaseCount('subscriptions', 1);
        $this->assertDatabaseCount('audit_logs', 2);
        $this->assertDatabaseHas('audit_logs', ['tenant_id' => $tenant, 'event_code' => 'subscription.trial_started']);
        $this->getJson(route('workspace.modules'))->assertOk()->assertExactJson(['modules' => ['M02', 'M03']]);

        [$manager, $code] = $this->manager();
        $this->actingAs($manager)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])->assertRedirect();
        $this->actingAs($manager->fresh())->post(route('admin.plans.retire', 'starter'))->assertRedirect(route('admin.plans.index'));
        $this->post(route('admin.plans.retire', 'starter'))->assertRedirect(route('admin.plans.index'));
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'plan.retired')->count());
        DB::table('plans')->where('code', 'starter')->update(['price' => '999.00']);
        DB::table('plan_modules')->where('module_code', 'M02')->update(['enabled' => false]);

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->getJson(route('workspace.modules'))
            ->assertOk()->assertExactJson(['modules' => ['M02', 'M03']]);
        $this->get(route('subscription.show'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('trialAvailable', false)->where('subscription.state', 'trial')->where('subscription.terms.price', '199.50'));
    }

    public function test_selected_tenant_and_owner_scope_prevent_forged_trials(): void
    {
        [$owner, $tenant, $branch] = $this->shop('my-shop');
        [, , $foreignBranch] = $this->shop('other-shop');
        $this->publishedPlan();
        $staff = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'user_id' => $staff->id, 'branch_id' => $branch, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])
            ->post(route('subscription.trial', 'other-shop'), ['plan_code' => 'starter'])->assertNotFound();
        $this->withSession(['workspace_branch' => $foreignBranch])->getJson(route('workspace.modules'))->assertNotFound();
        $this->actingAs($staff)->withSession(['workspace_branch' => $branch])
            ->post(route('subscription.trial', 'my-shop'), ['plan_code' => 'starter'])->assertNotFound();

        $this->assertDatabaseCount('subscriptions', 0);
    }

    public function test_trial_expires_at_its_boundary_and_cannot_be_restarted(): void
    {
        $this->travelTo(now()->startOfSecond());
        [$owner, , $branch] = $this->shop('my-shop');
        $this->publishedPlan();

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])
            ->post(route('subscription.trial', 'my-shop'), ['plan_code' => 'starter'])->assertRedirect();
        $this->travel(14)->days();

        $this->getJson(route('workspace.modules'))->assertOk()->assertExactJson(['modules' => []]);
        $this->from(route('subscription.show'))->post(route('subscription.trial', 'my-shop'), ['plan_code' => 'starter'])
            ->assertRedirect(route('subscription.show'))->assertSessionHasErrors('plan_code');
        $this->assertDatabaseCount('subscriptions', 1);
    }

    public function test_trial_respects_existing_branch_and_staff_limits(): void
    {
        [$owner, $tenant, $branch] = $this->shop('my-shop');
        $plan = $this->publishedPlan();
        DB::table('plans')->where('id', $plan)->update(['branch_limit' => 1, 'staff_limit' => 1]);
        $extra = DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'EXTRA', 'name_bn' => 'আরেকটি শাখা', 'created_at' => now(), 'updated_at' => now(),
        ]);

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])
            ->from(route('subscription.show'))->post(route('subscription.trial', 'my-shop'), ['plan_code' => 'starter'])->assertSessionHasErrors('plan_code');

        DB::table('branches')->where('id', $extra)->update(['archived_at' => now()]);
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'user_id' => User::factory()->create()->id, 'branch_id' => $branch,
            'all_branches' => false, 'status' => 'invited', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->post(route('subscription.trial', 'my-shop'), ['plan_code' => 'starter'])->assertSessionHasErrors('plan_code');
        $this->assertDatabaseCount('subscriptions', 0);
    }

    public function test_an_audit_failure_rolls_back_a_trial(): void
    {
        [$owner, , $branch] = $this->shop('my-shop');
        $this->publishedPlan();
        DB::listen(function (QueryExecuted $query): void {
            if (in_array('subscription.trial_started', $query->bindings, true)) {
                throw new RuntimeException('Audit write failed');
            }
        });

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])
            ->post(route('subscription.trial', 'my-shop'), ['plan_code' => 'starter'])->assertServerError();

        $this->assertDatabaseCount('subscriptions', 0);
    }

    public function test_granting_and_revoking_plan_access_keeps_the_reviewers_authenticator(): void
    {
        $google = new Google2FA;
        $secret = $google->generateSecretKey();
        $reviewer = User::factory()->create(['platform_shop_reviewer' => true, 'two_factor_secret' => $secret]);

        $this->artisan('platform:plan-management', ['action' => 'grant', 'email' => $reviewer->email])->assertSuccessful();
        $this->assertTrue($reviewer->fresh()->canManagePlans());
        $this->assertSame($secret, $reviewer->fresh()->two_factor_secret);
        $this->artisan('platform:plan-management', ['action' => 'revoke', 'email' => $reviewer->email])->assertSuccessful();
        $this->assertFalse($reviewer->fresh()->canManagePlans());
        $this->assertTrue($reviewer->fresh()->canReviewShops());
        $this->assertSame($secret, $reviewer->fresh()->two_factor_secret);
    }

    public function test_plan_listing_loads_modules_in_one_batch(): void
    {
        $this->withoutVite();
        [$manager, $code] = $this->manager();
        $this->actingAs($manager)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])->assertRedirect();
        $this->actingAs($manager->fresh());
        $this->publishedPlan();
        $reads = [];
        DB::listen(function (QueryExecuted $query) use (&$reads): void {
            if (preg_match('/^select\b.*\b(?:plans|plan_modules)\b/i', $query->sql)) {
                $reads[] = $query->sql;
            }
        });

        $this->get(route('admin.plans.index'))->assertInertia(fn (AssertableInertia $page) => $page->has('plans.data', 1));
        $this->assertCount(3, $reads);

        foreach (range(1, 5) as $index) {
            $this->publishedPlan('additional-'.$index);
        }
        $reads = [];
        $this->get(route('admin.plans.index'))->assertInertia(fn (AssertableInertia $page) => $page->has('plans.data', 6));
        $this->assertCount(3, $reads);
    }

    /** @return array{User, int, int} */
    private function shop(string $slug): array
    {
        $owner = User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertRedirect();
        $tenant = DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = DB::table('branches')->where('tenant_id', $tenant)->value('id');

        return [$owner, $tenant, $branch];
    }

    /** @return array{User, string} */
    private function manager(): array
    {
        $authenticator = new Google2FA;
        $secret = $authenticator->generateSecretKey();
        $manager = User::factory()->create(['platform_plan_manager' => true, 'two_factor_secret' => $secret]);

        return [$manager, $authenticator->getCurrentOtp($secret)];
    }

    private function planInput(string $code = 'starter'): array
    {
        return [
            'code' => $code, 'name_bn' => 'শুরুর প্ল্যান', 'name_en' => 'Starter', 'price' => '199.5',
            'term_days' => 30, 'trial_days' => 14, 'branch_limit' => 2, 'staff_limit' => 5,
            'storage_mb' => 256, 'modules' => ['M02', 'M03'],
        ];
    }

    private function publishedPlan(string $code = 'starter'): int
    {
        $data = $this->planInput($code);
        $plan = DB::table('plans')->insertGetId([
            'code' => $data['code'], 'name_bn' => $data['name_bn'], 'name_en' => $data['name_en'],
            'price' => '199.50', 'term_days' => $data['term_days'], 'trial_days' => $data['trial_days'],
            'branch_limit' => $data['branch_limit'], 'staff_limit' => $data['staff_limit'], 'storage_bytes' => 268435456,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('plan_modules')->insert(array_map(fn (string $code): array => [
            'plan_id' => $plan, 'module_code' => $code, 'created_at' => now(), 'updated_at' => now(),
        ], $data['modules']));

        return $plan;
    }
}
