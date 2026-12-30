<?php

namespace Tests\Feature;

use App\Models\User;
use App\Notifications\StaffInvitation;
use App\TenantRoles;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia;
use RuntimeException;
use Tests\TestCase;

class ShopManagementTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_owner_manages_additional_branches_within_the_current_snapshot_limit(): void
    {
        $this->withoutVite();
        [, $tenant, $main] = $this->shop('branch-shop');
        $this->withSession(['workspace_branch' => $main]);
        $index = route('manage.branches.index', 'branch-shop');
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.management', $index));
        $this->from($index)->post($index, [...$this->branch(), 'tenant_id' => 999, 'status' => 'inactive'])->assertRedirect($index);
        $additional = DB::table('branches')->where('tenant_id', $tenant)->where('code', 'NORTH')->firstOrFail();
        $this->assertSame('active', $additional->status);
        $this->put(route('manage.branches.update', ['branch-shop', $additional->id]), [...$this->branch('other-code'), 'name_bn' => 'উত্তর শাখা'])
            ->assertRedirect($index);
        $this->assertDatabaseHas('branches', ['id' => $additional->id, 'code' => 'NORTH', 'name_bn' => 'উত্তর শাখা']);
        $this->post($index, $this->branch('east'))->assertSessionHasErrors('code');
        $this->post(route('manage.branches.state', ['branch-shop', $main, 'archive']))->assertSessionHasErrors('branch');
        $this->withSession(['workspace_branch' => $additional->id])
            ->post(route('manage.branches.state', ['branch-shop', $additional->id, 'archive']))
            ->assertRedirect(route('dashboard'))->assertSessionMissing('workspace_branch');
        $this->withSession(['workspace_branch' => $main])->get($index.'?status=archived')
            ->assertInertia(fn (AssertableInertia $page) => $page->where('branches.data.0.id', $additional->id)->where('remaining', 1));
        $this->post($index, $this->branch())->assertSessionHasErrors('code');
        $restore = route('manage.branches.state', ['branch-shop', $additional->id, 'restore']);
        $this->post($restore)->assertRedirect($index.'?status=archived');
        $this->post($restore)->assertRedirect($index.'?status=archived');
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'branch.restored')->count());
    }

    public function test_invitations_require_verified_identity_and_reserve_a_seat_until_the_employee_accepts(): void
    {
        $this->withoutVite();
        [$owner, $tenant, $main] = $this->shop('invite-shop', staffLimit: 2);
        $worker = User::factory()->create();
        $visitor = User::factory()->create();
        $unverified = User::factory()->unverified()->create();
        $this->withSession(['workspace_branch' => $main]);
        $index = route('manage.staff.index', 'invite-shop');
        $this->from($index)->post($index, $this->staff($unverified, $main))->assertSessionHasErrors('email');
        $this->post($index, [...$this->staff($worker, $main), 'role' => 'owner'])->assertSessionHasErrors('role');
        $this->post($index, [...$this->staff($worker, $main), 'scope' => 'all'])->assertSessionHasErrors('branch_id');
        $this->post($index, [...$this->staff($worker, $main), 'tenant_id' => 999, 'status' => 'active'])->assertRedirect($index);
        $this->post($index, $this->staff($worker, $main))->assertRedirect($index);
        $this->post($index, $this->staff($visitor, $main))->assertSessionHasErrors('email');
        $id = DB::table('memberships')->where('user_id', $worker->id)->value('id');
        $accept = route('manage.invitations.respond', [$id, 'accept']);
        $this->actingAs($visitor)->post($accept)->assertNotFound();
        $this->actingAs($worker)->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('branches', 0)->where('invitations.0.acceptUrl', $accept)->where('shopMenu.urls.management', null));
        $this->post(route('workspace.select'), ['branch_id' => $main])->assertNotFound();
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()]);
        $this->from(route('dashboard'))->post($accept)->assertSessionHasErrors('invitation');
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()->addDay()]);
        $this->post($accept)->assertRedirect(route('dashboard'));
        $this->post($accept)->assertRedirect(route('dashboard'));
        $this->post(route('workspace.select'), ['branch_id' => $main])->assertRedirect(route('dashboard'));
        $this->assertDatabaseHas('memberships', ['id' => $id, 'tenant_id' => $tenant, 'branch_id' => $main, 'status' => 'active']);
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'membership.invited')->count());
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'membership.accepted')->count());
        $this->assertDatabaseHas('audit_logs', ['event_code' => 'membership.invited', 'tenant_id' => $tenant, 'user_id' => $owner->id]);
    }

    public function test_manager_permission_and_branch_scope_are_rechecked_after_role_or_shop_switch(): void
    {
        $this->withoutVite();
        [$owner, $tenant, $main] = $this->shop('manager-shop');
        $firstBranch = $this->additionalBranch($tenant);
        $manager = User::factory()->create();
        $id = $this->employee($tenant, $manager, $firstBranch, 'manager');
        [, $otherTenant, $otherMain] = $this->shop('manager-other', $owner);
        $this->employee($otherTenant, $manager, null, 'operator');
        $index = route('manage.branches.index', 'manager-shop');
        $this->actingAs($manager)->withSession(['workspace_branch' => $firstBranch])->get($index)
            ->assertInertia(fn (AssertableInertia $page) => $page->has('branches.data', 1)->where('branches.data.0.id', $firstBranch)
                ->where('createUrl', null)->where('staffUrl', null));
        $this->get(route('manage.staff.index', 'manager-shop'))->assertForbidden();
        $this->post($index, $this->branch('east'))->assertForbidden();
        $this->put(route('manage.branches.update', ['manager-shop', $main]), $this->branch())->assertNotFound();
        $this->put(route('manage.branches.update', ['manager-shop', $firstBranch]), [...$this->branch(), 'address' => 'পরীক্ষার ঠিকানা'])
            ->assertRedirect($index);
        $this->assertDatabaseHas('branches', ['id' => $firstBranch, 'address' => 'পরীক্ষার ঠিকানা']);
        $this->withSession(['workspace_branch' => $otherMain])->get(route('manage.branches.index', 'manager-other'))->assertForbidden();
        $this->get($index)->assertNotFound();

        $this->actingAs($owner)->withSession(['workspace_branch' => $main])
            ->put(route('manage.staff.update', ['manager-shop', $id]), $this->staff($manager, $firstBranch, 'operator'))->assertRedirect();
        $this->actingAs($manager)->withSession(['workspace_branch' => $firstBranch])->get($index)->assertForbidden();
        $this->assertDatabaseHas('model_has_roles', ['model_id' => $manager->id, 'tenant_id' => $otherTenant]);
        $this->assertDatabaseMissing('audit_logs', ['event_code' => 'branch.updated', 'subject_ref' => (string) $main]);
        $this->assertNull(getPermissionsTeamId());
    }

    public function test_a_person_without_an_account_is_added_by_the_shop_and_chooses_a_password_from_the_mail(): void
    {
        Notification::fake();
        [, $tenant, $main] = $this->shop('hire-shop');
        $this->withSession(['workspace_branch' => $main]);
        $index = route('manage.staff.index', 'hire-shop');
        $invite = ['email' => 'New.Hand@example.test', 'role' => 'operator', 'scope' => 'branch', 'branch_id' => $main];
        $this->from($index)->post($index, $invite)->assertSessionHasErrors('name');
        $this->assertDatabaseMissing('users', ['email' => 'new.hand@example.test']);

        $this->post($index, [...$invite, 'name' => 'New Hand'])->assertRedirect($index)
            ->assertSessionHas('status', __('shop_management.invited_by_mail'));
        $staff = User::query()->where('email', 'new.hand@example.test')->firstOrFail();
        $this->assertSame('pending', $staff->status);
        $this->assertFalse($staff->hasVerifiedEmail());
        $this->assertDatabaseHas('memberships', ['tenant_id' => $tenant, 'user_id' => $staff->id, 'status' => 'invited']);
        // Sending the same invitation again sends the link again.
        $this->post($index, [...$invite, 'name' => 'New Hand'])->assertSessionHas('status', __('shop_management.invited_by_mail'));
        $this->assertDatabaseCount('users', 2);
        $token = '';
        Notification::assertSentToTimes($staff, StaffInvitation::class, 2);
        Notification::assertSentTo($staff, StaffInvitation::class, function (StaffInvitation $notification) use ($staff, &$token): bool {
            $url = $notification->toMail($staff)->actionUrl;
            $token = basename((string) parse_url($url, PHP_URL_PATH));

            return str_starts_with($url, url('/reset-password/')) && str_contains($url, 'email=new.hand%40example.test');
        });

        Auth::guard('web')->logout();
        $this->flushSession()->post(route('password.update'), [
            'token' => $token, 'email' => $staff->email, 'password' => 'a-long-new-password', 'password_confirmation' => 'a-long-new-password',
        ])->assertSessionHasNoErrors()->assertRedirect(route('login'));
        $staff->refresh();
        $this->assertSame('active', $staff->status);
        $this->assertTrue($staff->hasVerifiedEmail());

        $membership = DB::table('memberships')->where('user_id', $staff->id)->value('id');
        $this->actingAs($staff)->post(route('manage.invitations.respond', [$membership, 'accept']))->assertRedirect(route('dashboard'));
        $this->assertDatabaseHas('memberships', ['id' => $membership, 'status' => 'active']);
    }

    public function test_staff_suspension_and_revocation_take_effect_and_pending_assignments_block_branch_archive(): void
    {
        [$owner, $tenant, $main] = $this->shop('staff-workflow', staffLimit: 2);
        $second = $this->additionalBranch($tenant);
        $worker = User::factory()->create();
        $replacement = User::factory()->create();
        $this->withSession(['workspace_branch' => $main]);
        $index = route('manage.staff.index', 'staff-workflow');
        $this->from($index)->post($index, $this->staff($worker, $second))->assertRedirect($index);
        $id = DB::table('memberships')->where('user_id', $worker->id)->value('id');
        $this->post(route('manage.branches.state', ['staff-workflow', $second, 'archive']))->assertSessionHasErrors('branch');
        $this->actingAs($worker)->post(route('manage.invitations.respond', [$id, 'accept']))->assertRedirect();
        $this->actingAs($owner)->withSession(['workspace_branch' => $main])
            ->post(route('manage.staff.state', ['staff-workflow', $id, 'suspend']))->assertRedirect($index);
        $this->actingAs($worker)->withSession(['workspace_branch' => $second])->getJson(route('workspace.modules'))->assertNotFound();

        $this->actingAs($owner)->withSession(['workspace_branch' => $main])->post($index, $this->staff($replacement, null))->assertRedirect();
        $replacementId = DB::table('memberships')->where('user_id', $replacement->id)->value('id');
        $resume = route('manage.staff.state', ['staff-workflow', $id, 'resume']);
        $this->from($index)->post($resume)->assertSessionHasErrors('staff');
        $this->actingAs($replacement)->post(route('manage.invitations.respond', [$replacementId, 'decline']))->assertRedirect();
        $this->actingAs($owner)->post($resume)->assertRedirect($index);
        $revoke = route('manage.staff.state', ['staff-workflow', $id, 'revoke']);
        $this->post($revoke)->assertRedirect($index);
        $this->post($revoke)->assertRedirect($index);
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'membership.revoked')->count());
        $this->assertDatabaseMissing('model_has_roles', ['model_id' => $worker->id, 'tenant_id' => $tenant]);
        $this->post($index, $this->staff($worker, null))->assertRedirect($index);
        $this->actingAs($worker)->post(route('manage.invitations.respond', [$id, 'accept']))->assertRedirect();
        $this->assertDatabaseHas('memberships', ['id' => $id, 'status' => 'active', 'all_branches' => true, 'branch_id' => null]);
        $this->post(route('workspace.select'), ['branch_id' => $main])->assertRedirect();
        $this->post(route('workspace.select'), ['branch_id' => $second])->assertRedirect();
    }

    public function test_management_cannot_cross_tenants_escalate_owner_or_bypass_plan(): void
    {
        [$owner, $tenant, $main] = $this->shop('bound-shop');
        [, $otherTenant, $otherMain] = $this->shop('bound-other', $owner);
        $worker = User::factory()->create();
        $foreignStaff = $this->employee($otherTenant, $worker, $otherMain, 'operator');
        $this->withSession(['workspace_branch' => $main]);
        $ownStaff = route('manage.staff.index', 'bound-shop');
        $this->from($ownStaff)->post($ownStaff, $this->staff($worker, $otherMain))->assertSessionHasErrors('branch_id');
        $this->post(route('manage.staff.state', ['bound-shop', $foreignStaff, 'revoke']))->assertNotFound();
        $this->post(route('manage.branches.store', 'bound-other'), $this->branch())->assertNotFound();
        $ownerMembership = DB::table('memberships')->where('tenant_id', $tenant)->where('user_id', $owner->id)->value('id');
        $this->post(route('manage.staff.state', ['bound-shop', $ownerMembership, 'revoke']))->assertForbidden();
        $this->put(route('manage.staff.update', ['bound-shop', $ownerMembership]), $this->staff($worker, null))->assertForbidden();
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()]);
        $this->get($ownStaff)->assertForbidden();
        $this->post(route('manage.branches.store', 'bound-shop'), $this->branch())->assertForbidden();
    }

    public function test_staff_list_batches_roles_and_paginates(): void
    {
        $this->withoutVite();
        [, $tenant, $main] = $this->shop('roster-shop');
        $this->withSession(['workspace_branch' => $main]);
        $url = route('manage.staff.index', 'roster-shop');
        $reads = 0;
        DB::listen(function (QueryExecuted $event) use (&$reads): void {
            if (preg_match('/^select\b.*(?:\bjoin [\x60"]users[\x60"]|\bfrom [\x60"]model_has_roles[\x60"])/i', $event->sql)) {
                $reads++;
            }
        });
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page->has('members.data', 1)->where('members.data.0.role', 'owner'));
        $this->assertSame(3, $reads);
        foreach (User::factory()->count(26)->create() as $staff) {
            $this->employee($tenant, $staff, $main, 'operator');
        }
        $reads = 0;
        $this->get($url.'?page=2')->assertInertia(fn (AssertableInertia $page) => $page->has('members.data', 2)
            ->where('members.data.0.role', 'operator')->where('members.total', 27));
        $this->assertSame(3, $reads);
    }

    public function test_invite_rolls_back_membership_and_role_if_its_audit_write_fails(): void
    {
        [, $tenant, $main] = $this->shop('audit-shop');
        $staff = User::factory()->create();
        $this->withSession(['workspace_branch' => $main]);
        DB::listen(function (QueryExecuted $event): void {
            if (in_array('membership.invited', $event->bindings, true)) {
                throw new RuntimeException('Audit write failed.');
            }
        });
        $this->post(route('manage.staff.store', 'audit-shop'), $this->staff($staff, $main, 'manager'))->assertServerError();
        $this->assertDatabaseMissing('memberships', ['tenant_id' => $tenant, 'user_id' => $staff->id]);
        $this->assertDatabaseMissing('roles', ['tenant_id' => $tenant, 'name' => 'manager']);
        $this->assertDatabaseMissing('model_has_roles', ['tenant_id' => $tenant, 'model_id' => $staff->id]);
    }

    /** @return array{User, int, int} */
    private function shop(string $slug, ?User $owner = null, int $staffLimit = 4): array
    {
        $owner ??= User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertRedirect();
        $tenant = DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = DB::table('branches')->where('tenant_id', $tenant)->value('id');
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00',
            'term_days' => 30, 'branch_limit' => 10, 'staff_limit' => 10, 'storage_bytes' => 0,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active',
            'starts_at' => now()->subDay(), 'ends_at' => now()->addDay(), 'created_at' => now(), 'updated_at' => now(),
            'terms_snapshot' => json_encode(['modules' => ['M02'], 'staff_limit' => $staffLimit, 'branch_limit' => 2]),
        ]);

        return [$owner, $tenant, $branch];
    }

    private function branch(string $code = 'north'): array
    {
        return ['code' => $code, 'name_bn' => 'পরীক্ষার শাখা', 'name_en' => 'North Branch'];
    }

    private function additionalBranch(int $tenant): int
    {
        return DB::table('branches')->insertGetId([
            ...$this->branch('NORTH'), 'tenant_id' => $tenant, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function staff(User $user, ?int $branch, string $role = 'operator'): array
    {
        return ['email' => $user->email, 'role' => $role, 'scope' => $branch === null ? 'all' : 'branch', 'branch_id' => $branch];
    }

    private function employee(int $tenant, User $user, ?int $branch, string $role): int
    {
        $id = DB::table('memberships')->insertGetId([
            'tenant_id' => $tenant, 'user_id' => $user->id, 'branch_id' => $branch, 'all_branches' => $branch === null,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);

        return $id;
    }
}
