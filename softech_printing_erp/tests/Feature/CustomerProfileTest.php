<?php

namespace Tests\Feature;

use App\CustomerProfiles;
use App\Models\User;
use App\TenantRoles;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class CustomerProfileTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_the_customer_directory_requires_a_selected_branch_m12_and_an_authorized_role(): void
    {
        $url = route('customers.index');
        $this->get($url)->assertRedirect(route('login'));
        [, $tenant, $branch] = $this->shop('customer-access', ['M11']);
        $this->get($url)->assertNotFound();
        $this->withSession(['workspace_branch' => $branch])->get($url)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.customers', null));
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M12']])]);
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.customers', $url));
        $this->get($url)->assertOk()->assertHeader('Cache-Control', 'no-store, private');

        $operator = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $operator->id, 'all_branches' => false, 'status' => 'active',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($operator, $tenant, 'cashier');
        $this->actingAs($operator)->get($url)->assertForbidden();
        TenantRoles::assign($operator, $tenant, 'operator');
        $this->get($url)->assertOk();
        DB::table('memberships')->where('user_id', $operator->id)->where('tenant_id', $tenant)->update(['status' => 'suspended']);
        $this->get($url)->assertNotFound();
    }

    public function test_customer_profiles_preserve_shared_numbers_and_search_keeps_contact_data_out_of_urls(): void
    {
        [, $tenant, $branch] = $this->shop('customer-directory');
        $this->withSession(['workspace_branch' => $branch]);
        $this->post(route('customers.store'), ['name' => 'পরীক্ষা এক', 'phone' => '০১৭০০ ০০০০০০', 'email' => 'one@example.test', 'address' => 'পরীক্ষার ঠিকানা'])
            ->assertRedirect()->assertSessionHasNoErrors();
        // A second profile with the number is warned about first, and saved once the person says so.
        $this->post(route('customers.store'), ['name' => 'পরীক্ষা দুই', 'phone' => '+8801700000000'])
            ->assertSessionHasErrors(['phone', 'duplicate' => route('customers.edit', DB::table('customers')->where('tenant_id', $tenant)->value('id'))]);
        $this->assertDatabaseMissing('customers', ['name' => 'পরীক্ষা দুই']);
        $this->post(route('customers.store'), ['name' => 'পরীক্ষা দুই', 'phone' => '+8801700000000', 'confirm_duplicate' => true])
            ->assertRedirect()->assertSessionHasNoErrors();
        $this->post(route('customers.store'), ['name' => 'Sample % sign'])->assertRedirect()->assertSessionHasNoErrors();
        $this->assertSame(2, DB::table('customers')->where('tenant_id', $tenant)->where('phone', '+8801700000000')->count());

        $response = $this->postJson(route('customers.search'), ['term' => '০১৭০০০০০০০০', 'archived' => false])
            ->assertOk()->assertJsonCount(2, 'customers')->assertJsonPath('hasMore', false)
            ->assertJsonMissingPath('customers.0.email')->assertJsonMissingPath('customers.0.address');
        foreach ($response->json('customers') as $entry) {
            $this->assertNull(parse_url($entry['url'], PHP_URL_QUERY));
        }
        $this->postJson(route('customers.search'), ['term' => 'পরীক্ষা', 'archived' => false])->assertOk()->assertJsonCount(2, 'customers');
        $this->postJson(route('customers.search'), ['term' => '%', 'archived' => false])->assertOk()->assertJsonCount(1, 'customers')
            ->assertJsonPath('customers.0.name', 'Sample % sign');
        // Any part of a name, or the last digits of a phone.
        $this->postJson(route('customers.search'), ['term' => 'দুই', 'archived' => false])->assertOk()->assertJsonCount(1, 'customers');
        $this->postJson(route('customers.search'), ['term' => '০০০০', 'archived' => false])->assertOk()->assertJsonCount(2, 'customers');
        $this->postJson(route('customers.search'), ['term' => '000', 'archived' => false])->assertOk()->assertJsonCount(0, 'customers');
        $this->get(route('customers.search'))->assertMethodNotAllowed();
        $this->assertStringNotContainsString('one@example.test', DB::table('audit_logs')->where('event_code', 'customer.created')->first()->changes);

        $otherBranch = DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $otherBranch])->get(route('customers.index'))
            ->assertInertia(fn (AssertableInertia $page) => $page->has('customers.data', 3));
        $this->from(route('customers.create'))->post(route('customers.store'), ['name' => 'Private Draft', 'phone' => 'invalid phone'])
            ->assertSessionHasErrors('phone')->assertSessionMissing('_old_input');
    }

    public function test_profile_edits_detect_conflicts_audit_success_and_support_archive_and_restore(): void
    {
        [, $tenant, $branch] = $this->shop('customer-edit');
        $this->withSession(['workspace_branch' => $branch]);
        $id = $this->customer($tenant);
        $url = route('customers.edit', $id);
        $revision = CustomerProfiles::revision(DB::table('customers')->find($id));
        $this->put(route('customers.update', $id), ['name' => 'Updated', 'revision' => $revision])
            ->assertRedirect($url)->assertSessionHasNoErrors();
        $this->from($url)->put(route('customers.update', $id), ['name' => 'Stale', 'revision' => $revision])
            ->assertSessionHasErrors('revision')->assertSessionMissing('_old_input');
        $this->assertDatabaseHas('customers', ['id' => $id, 'name' => 'Updated']);

        $this->post(route('customers.archive', $id))->assertRedirect($url);
        $this->post(route('customers.archive', $id))->assertRedirect($url);
        $this->get(route('customers.index'))->assertInertia(fn (AssertableInertia $page) => $page->has('customers.data', 0));
        $this->get(route('customers.index', ['view' => 'archived']))
            ->assertInertia(fn (AssertableInertia $page) => $page->where('customers.data.0.id', $id));
        $this->put(route('customers.update', $id), ['name' => 'Archived draft', 'revision' => $revision])->assertNotFound();
        $this->post(route('customers.restore', $id))->assertRedirect($url);
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'customer.archived')->count());
        $this->assertDatabaseHas('customers', ['id' => $id, 'archived_at' => null]);
    }

    public function test_consent_is_append_only_with_explicit_withdrawal_even_after_archiving(): void
    {
        [$actor, $tenant, $branch] = $this->shop('customer-consent');
        $this->withSession(['workspace_branch' => $branch]);
        $id = $this->customer($tenant);
        $profile = route('customers.edit', $id);
        $url = route('customers.consent', $id);
        $this->get($profile)->assertInertia(fn (AssertableInertia $page) => $page->where('latest', null)->has('history.data', 0));
        $this->freezeTime();
        $this->post($url, ['decision' => true, 'previous' => 0])->assertRedirect($profile);
        $grant = DB::table('consent_records')->value('id');
        $this->post($url, ['decision' => true, 'previous' => 0])->assertRedirect($profile);
        $this->assertDatabaseCount('consent_records', 1);
        $this->post($url, ['decision' => false, 'previous' => 0])->assertSessionHasErrors('decision');
        $this->post(route('customers.archive', $id))->assertRedirect($profile);
        $this->post($url, ['decision' => false, 'previous' => $grant])->assertRedirect($profile)->assertSessionHasNoErrors();
        $this->get($profile)->assertInertia(fn (AssertableInertia $page) => $page->where('latest.decision', false)
            ->has('history.data', 2)->where('history.data.0.decision', false)->where('history.data.1.decision', true));
        $this->assertDatabaseHas('consent_records', [
            'id' => $grant, 'decision' => true, 'actor_user_id' => $actor->id, 'policy_version' => 'job-contact-v1',
        ]);
        $this->assertSame(2, DB::table('audit_logs')->where('event_code', 'customer.consent_recorded')->count());
    }

    public function test_customers_and_consent_actions_cannot_cross_tenants(): void
    {
        [, $tenant] = $this->shop('customer-first');
        $id = $this->customer($tenant);
        [, $otherTenant, $branch] = $this->shop('customer-second');
        $this->withSession(['workspace_branch' => $branch])->get(route('customers.edit', $id))->assertNotFound();
        $this->postJson(route('customers.search'), ['term' => 'Sample', 'archived' => false])->assertOk()->assertJsonCount(0, 'customers');
        $this->put(route('customers.update', $id), ['name' => 'Cross tenant', 'revision' => str_repeat('0', 64)])->assertNotFound();
        $this->post(route('customers.consent', $id), ['decision' => false, 'previous' => 0])->assertNotFound();
        $this->post(route('customers.archive', $id))->assertNotFound();
        $this->expectException(QueryException::class);
        DB::table('consent_records')->insert([
            'tenant_id' => $otherTenant, 'customer_id' => $id, 'purpose' => 'job_contact',
            'decision' => true, 'policy_version' => 'job-contact-v1', 'occurred_at' => now(),
        ]);
    }

    public function test_the_directory_uses_the_same_two_customer_queries_as_the_list_grows(): void
    {
        [, $tenant, $branch] = $this->shop('customer-queries');
        $this->withSession(['workspace_branch' => $branch]);
        $count = function (): int {
            DB::enableQueryLog();
            DB::flushQueryLog();
            $this->get(route('customers.index'))->assertOk();
            $queries = collect(DB::getQueryLog())->filter(fn (array $entry): bool => str_contains($entry['query'], 'customers'));
            DB::disableQueryLog();

            return $queries->count();
        };
        // One query counts the customers and one reads the page.
        $this->customer($tenant);
        $this->assertSame(2, $count());
        for ($i = 0; $i < 28; $i++) {
            $this->customer($tenant);
        }
        $this->assertSame(2, $count());
        $this->get(route('customers.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('customers.data', 25)->where('customers.next_page_url', route('customers.index', ['page' => 2])));
    }

    public function test_a_customer_is_added_from_the_counter_and_a_known_number_is_pointed_out_first(): void
    {
        [, $tenant, $branch] = $this->shop('quick-customer');
        $this->withSession(['workspace_branch' => $branch]);
        $url = route('customers.quick');

        $this->postJson($url, ['name' => 'রহিম', 'phone' => '০১৭০০ ০০০০০০'])->assertCreated()
            ->assertJsonPath('customer.name', 'রহিম')->assertHeader('Cache-Control', 'no-store, private');
        $first = DB::table('customers')->where('tenant_id', $tenant)->first();
        $this->assertSame('+8801700000000', $first->phone);

        // The same number again is not saved until the person says so.
        $this->postJson($url, ['name' => 'করিম', 'phone' => '01700000000'])->assertOk()
            ->assertJsonPath('existing.name', 'রহিম')->assertJsonPath('existing.customer.id', (int) $first->id);
        $this->assertDatabaseCount('customers', 1);
        $this->postJson($url, ['name' => 'করিম', 'phone' => '01700000000', 'confirm_duplicate' => true])->assertCreated();
        $this->assertDatabaseCount('customers', 2);

        // An archived profile is named but cannot be chosen.
        DB::table('customers')->where('tenant_id', $tenant)->update(['archived_at' => now()]);
        $this->postJson($url, ['name' => 'সালমা', 'phone' => '01700000000'])->assertOk()->assertJsonPath('existing.customer', null);

        $this->postJson($url, ['name' => '', 'phone' => '12'])->assertUnprocessable()->assertJsonValidationErrors(['name', 'phone']);
    }

    public function test_only_those_who_may_open_the_customer_list_can_add_from_the_counter(): void
    {
        [, $tenant, $branch] = $this->shop('quick-cashier', ['M12', 'M13']);
        $cashier = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $cashier->id, 'all_branches' => false, 'status' => 'active',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($cashier, $tenant, 'cashier');

        $this->actingAs($cashier)->withSession(['workspace_branch' => $branch])->postJson(route('customers.quick'), ['name' => 'রহিম'])->assertForbidden();
        $this->get(route('invoices.counter'))->assertInertia(fn (AssertableInertia $page) => $page->where('addCustomerUrl', null));
        $this->assertDatabaseCount('customers', 0);
    }

    /** @return array{User, int, int} */
    private function shop(string $slug, array $modules = ['M12']): array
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
            'branch_limit' => 2, 'staff_limit' => 2, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(3),
            'terms_snapshot' => json_encode(['modules' => $modules]), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return [$owner, $tenant, $branch];
    }

    private function customer(int $tenant): int
    {
        return DB::table('customers')->insertGetId([
            'tenant_id' => $tenant, 'name' => 'Sample Customer', 'created_at' => now(), 'updated_at' => now(),
        ]);
    }
}
