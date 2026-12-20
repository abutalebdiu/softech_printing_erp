<?php

namespace Tests\Feature;

use App\FileTransfers;
use App\Models\User;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use RuntimeException;
use Tests\TestCase;

class ShopLifecycleTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_suspension_cuts_off_the_shop_at_once_and_reactivation_restores_it(): void
    {
        [$owner, $shop, $branch] = $this->shop('demo-studio');
        $token = $this->uploadLink($shop->id, $branch, $owner);
        $reviewer = $this->reviewer();
        $link = url()->signedRoute('transfer.public.show', ['token' => $token]);
        $this->assertNotNull(FileTransfers::intake($token));

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->get(route('customers.index'))->assertOk();

        $this->signInReviewer($reviewer);
        $this->change($shop, 'suspend', 'মাসিক ফি বকেয়া আছে')->assertRedirect(route('admin.shops.show', $shop->slug));
        $this->assertDatabaseHas('tenants', ['id' => $shop->id, 'status' => 'suspended']);

        $this->flushSession()->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->get(route('customers.index'))->assertNotFound();
        $this->post(route('workspace.select'), ['branch_id' => $branch])->assertNotFound();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('branches', 0)->where('blockedShops.0.status', 'suspended')->where('selectedBranch', null));
        $this->get(route('shops.registration.show', $shop->slug))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shop.status', 'suspended'));
        $this->get($link)->assertGone();

        $this->signInReviewer($reviewer);
        $this->change($shop, 'reactivate', 'ফি পরিশোধ হয়েছে')->assertRedirect();

        $this->flushSession()->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->get(route('customers.index'))->assertOk();
        $this->assertNotNull(FileTransfers::intake($token));
    }

    public function test_each_change_is_audited_once_with_its_reason(): void
    {
        [, $shop] = $this->shop('demo-studio');
        $reviewer = $this->reviewer();
        $this->signInReviewer($reviewer);

        $this->change($shop, 'suspend', 'Fee overdue')->assertRedirect();
        $this->change($shop, 'suspend', 'Sent twice')->assertRedirect();
        $this->change($shop, 'archive', 'Shop closed for good')->assertRedirect();

        $this->assertDatabaseHas('tenants', ['id' => $shop->id, 'status' => 'archived']);
        $events = DB::table('audit_logs')->where('tenant_id', $shop->id)
            ->whereIn('event_code', ['tenant.suspended', 'tenant.archived'])->orderBy('id')->get();
        $this->assertSame(['tenant.suspended', 'tenant.archived'], $events->pluck('event_code')->all());
        $this->assertSame([$reviewer->id, $reviewer->id], $events->pluck('user_id')->all());
        $this->assertSame('Fee overdue', json_decode($events[0]->changes, true)['reason']);

        $this->get(route('admin.shops.show', $shop->slug))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shop.status', 'archived')->has('shop.actions', 0)
            ->where('shop.history.0.event', 'tenant.archived')->where('shop.history.1.reason', 'Fee overdue'));
    }

    public function test_only_the_allowed_status_changes_are_possible(): void
    {
        [, $active] = $this->shop('active-studio');
        [, $pending] = $this->shop('pending-studio', 'pending');
        $this->signInReviewer($this->reviewer());

        $this->change($pending, 'suspend', 'Not verified yet')->assertConflict();
        $this->change($pending, 'reactivate', 'Not verified yet')->assertConflict();
        $this->change($active, 'archive', 'Skipping suspension')->assertConflict();
        $this->post('/admin/shops/active-studio/state/delete', ['reason' => 'No such action'])->assertNotFound();
        $this->post(route('admin.shops.state', ['missing-studio', 'suspend']), ['reason' => 'No such shop'])->assertNotFound();

        $this->assertDatabaseHas('tenants', ['id' => $pending->id, 'status' => 'pending']);
        $this->assertDatabaseHas('tenants', ['id' => $active->id, 'status' => 'active']);
    }

    public function test_a_reason_is_required(): void
    {
        [, $shop] = $this->shop('demo-studio');
        $this->signInReviewer($this->reviewer());
        $page = route('admin.shops.show', $shop->slug);

        foreach (['', 'কম', str_repeat('ক', 501)] as $reason) {
            $this->from($page)->post(route('admin.shops.state', [$shop->slug, 'suspend']), ['reason' => $reason])
                ->assertRedirect($page)->assertSessionHasErrors('reason');
        }

        $this->assertDatabaseHas('tenants', ['id' => $shop->id, 'status' => 'active']);
    }

    public function test_changes_need_the_review_capability_and_a_second_factor(): void
    {
        [$owner, $shop] = $this->shop('demo-studio');
        $manager = User::factory()->create(['platform_plan_manager' => true]);

        $this->actingAs($owner);
        $this->change($shop, 'suspend', 'Trying as the owner')->assertForbidden();
        $this->actingAs($manager);
        $this->change($shop, 'suspend', 'Trying as plan manager')->assertForbidden();
        $this->actingAs($this->reviewer());
        $this->change($shop, 'suspend', 'No authenticator yet')->assertRedirect(route('admin.two-factor.show'));

        $this->assertDatabaseHas('tenants', ['id' => $shop->id, 'status' => 'active']);
    }

    public function test_a_reviewer_who_works_in_the_shop_cannot_change_it_but_an_invitation_does_not_block(): void
    {
        [, $shop] = $this->shop('demo-studio');
        $reviewer = $this->reviewer();
        $membership = DB::table('memberships')->insertGetId([
            'tenant_id' => $shop->id, 'user_id' => $reviewer->id, 'all_branches' => true, 'status' => 'active',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->signInReviewer($reviewer);

        $this->change($shop, 'suspend', 'My own shop')->assertForbidden();
        $this->get(route('admin.shops.show', $shop->slug))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shop.insider', true)->has('shop.actions', 0));

        DB::table('memberships')->where('id', $membership)->update(['status' => 'invited']);
        $this->change($shop, 'suspend', 'Only invited')->assertRedirect();
        $this->assertDatabaseHas('tenants', ['id' => $shop->id, 'status' => 'suspended']);
    }

    public function test_status_rolls_back_when_the_change_cannot_be_audited(): void
    {
        [, $shop] = $this->shop('demo-studio');
        $this->signInReviewer($this->reviewer());

        DB::listen(function (QueryExecuted $query): void {
            if (in_array('tenant.suspended', $query->bindings, true)) {
                throw new RuntimeException('Audit write failed');
            }
        });

        $this->change($shop, 'suspend', 'Fee overdue')->assertServerError();
        $this->assertDatabaseHas('tenants', ['id' => $shop->id, 'status' => 'active']);
    }

    public function test_the_shop_list_filters_by_status_and_treats_search_text_literally(): void
    {
        $this->shop('alpha-studio');
        $this->shop('beta-studio');
        $this->shop('waiting-studio', 'pending');
        $this->signInReviewer($this->reviewer());

        $this->get(route('admin.shops.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('filters.status', 'pending')->has('shops.data', 1));
        $this->get(route('admin.shops.index', ['status' => 'active']))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('shops.data', 2));
        $this->get(route('admin.shops.index', ['status' => 'active', 'q' => 'beta']))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('shops.data', 1)->where('shops.data.0.url', route('admin.shops.show', 'beta-studio')));
        foreach (['%', '_', '!'] as $wildcard) {
            $this->get(route('admin.shops.index', ['status' => 'active', 'q' => $wildcard]))
                ->assertInertia(fn (AssertableInertia $page) => $page->has('shops.data', 0));
        }
        $this->get(route('admin.shops.index', ['status' => 'deleted']))->assertSessionHasErrors('status');
    }

    private function change(object $shop, string $action, string $reason): TestResponse
    {
        return $this->post(route('admin.shops.state', [$shop->slug, $action]), ['reason' => $reason]);
    }

    /** @return array{User, object, int} */
    private function shop(string $slug, string $status = 'active'): array
    {
        $owner = User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertRedirect();
        $shop = DB::table('tenants')->where('slug', $slug)->firstOrFail();
        $branch = DB::table('branches')->where('tenant_id', $shop->id)->value('id');

        if ($status === 'active') {
            DB::table('tenants')->where('id', $shop->id)->update(['status' => 'active', 'verified_at' => now()]);
            $plan = DB::table('plans')->insertGetId([
                'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00', 'term_days' => 30,
                'branch_limit' => 2, 'staff_limit' => 2, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
            ]);
            DB::table('subscriptions')->insert([
                'tenant_id' => $shop->id, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(),
                'ends_at' => now()->addDays(3), 'terms_snapshot' => json_encode(['modules' => ['M11', 'M12']]),
                'created_at' => now(), 'updated_at' => now(),
            ]);
        }

        return [$owner, $shop, $branch];
    }

    private function uploadLink(int $tenant, int $branch, User $owner): string
    {
        $token = Str::random(48);
        DB::table('upload_sessions')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'token_hash' => hash('sha256', $token),
            'pin_hash' => Hash::make('123456'), 'expires_at' => now()->addMinutes(30), 'max_files' => 5, 'state' => 'active',
            'created_at' => now(), 'updated_at' => now(),
        ]);

        return $token;
    }

    private function reviewer(): User
    {
        return User::factory()->create(['platform_shop_reviewer' => true, 'two_factor_secret' => (new Google2FA)->generateSecretKey()]);
    }

    /** Each authenticator time step works once, so forget the used step to allow signing in again. */
    private function signInReviewer(User $reviewer): void
    {
        $reviewer->fresh()->forceFill(['two_factor_last_used_step' => null])->save();
        $otp = (new Google2FA)->getCurrentOtp($reviewer->two_factor_secret);
        $this->flushSession()->actingAs($reviewer)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $otp])
            ->assertSessionHasNoErrors()->assertRedirect();
        $this->actingAs($reviewer->fresh());
    }
}
