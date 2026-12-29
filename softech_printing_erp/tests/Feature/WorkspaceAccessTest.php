<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class WorkspaceAccessTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_guest_and_unverified_users_cannot_open_workspace(): void
    {
        $this->get(route('dashboard'))->assertRedirect(route('login'));

        $this->actingAs(User::factory()->unverified()->create())
            ->get(route('dashboard'))->assertRedirect(route('verification.notice'));
    }

    public function test_branch_list_includes_only_the_users_current_tenant_and_branch_grants(): void
    {
        $this->withoutVite();
        $user = User::factory()->create();
        $restrictedTenant = $this->tenant('one');
        $allBranchesTenant = $this->tenant('two');
        $otherTenant = $this->tenant('three');
        $suspendedTenant = $this->tenant('four', 'suspended');
        $allowed = $this->branch($restrictedTenant, 'MAIN');
        $first = $this->branch($allBranchesTenant, 'MAIN');
        $second = $this->branch($allBranchesTenant, 'SECOND');
        $this->branch($restrictedTenant, 'UNASSIGNED');
        $this->branch($allBranchesTenant, 'ARCHIVED', archived: true);
        $this->branch($otherTenant, 'OTHER');
        $this->branch($suspendedTenant, 'SUSPENDED');
        $this->grant($user, $restrictedTenant, $allowed);
        $this->grant($user, $allBranchesTenant);
        $this->grant($user, $suspendedTenant);

        $this->actingAs($user)->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('Workspace', shouldExist: false)
            ->has('branches', 3)
            ->where('branches.0.id', $allowed)
            ->where('branches.1.id', $first)
            ->where('branches.2.id', $second));
    }

    public function test_an_invitation_names_the_role_that_is_offered(): void
    {
        $this->withoutVite();
        $user = User::factory()->create();
        $tenant = $this->tenant('invites');
        $this->grant($user, $tenant, $this->branch($tenant, 'MAIN'), 'invited');
        TenantRoles::assign($user, $tenant, 'cashier');

        $this->actingAs($user)->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('Workspace', shouldExist: false)->has('invitations', 1)->where('invitations.0.role', 'cashier')->missing('invitations.0.tenant_id'));
    }

    public function test_branch_switch_rejects_another_tenants_branch_and_resolves_tenant_on_server(): void
    {
        $user = User::factory()->create();
        $tenant = $this->tenant('one');
        $otherTenant = $this->tenant('two');
        $allowed = $this->branch($tenant, 'MAIN');
        $other = $this->branch($otherTenant, 'MAIN');
        $this->grant($user, $tenant, $allowed);

        $this->actingAs($user)->post(route('workspace.select'), ['branch_id' => $other])
            ->assertNotFound()->assertSessionMissing('workspace_branch');

        $this->post(route('workspace.select'), ['branch_id' => $allowed, 'tenant_id' => $otherTenant])
            ->assertRedirect(route('dashboard'))->assertSessionHas('workspace_branch', $allowed);
    }

    public function test_saved_branch_is_cleared_when_membership_is_revoked(): void
    {
        $this->withoutVite();
        $user = User::factory()->create();
        $tenant = $this->tenant('one');
        $branch = $this->branch($tenant, 'MAIN');
        $this->grant($user, $tenant, $branch, 'revoked');

        $this->actingAs($user)->withSession(['workspace_branch' => $branch])->get(route('dashboard'))
            ->assertInertia(fn (AssertableInertia $page) => $page->has('branches', 0)->where('selectedBranch', null))
            ->assertSessionMissing('workspace_branch');
    }

    public function test_a_shop_page_asked_for_before_signing_in_takes_the_only_branch_or_asks_which(): void
    {
        $this->withoutVite();
        $tenant = $this->tenant('chooser');
        $first = $this->branch($tenant, 'MAIN');
        $user = User::factory()->create();
        $this->grant($user, $tenant);
        TenantRoles::assign($user, $tenant, TenantRoles::OWNER);
        $page = route('manage.branches.index', 'chooser', false);

        // One branch: there is nothing to choose, so signing in takes it and the page opens.
        $this->get($page)->assertRedirect(route('login'));
        $this->post(route('login'), ['email' => $user->email, 'password' => 'password'])->assertRedirect($page)->assertSessionHas('workspace_branch', $first);

        $second = $this->branch($tenant, 'SECOND');
        $this->post(route('logout'));
        $this->get($page)->assertRedirect(route('login'));
        $this->post(route('login'), ['email' => $user->email, 'password' => 'password'])->assertRedirect($page)->assertSessionMissing('workspace_branch');
        $this->get($page)->assertRedirect(route('dashboard'));
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $inertia) => $inertia->where('pageWaiting', true));
        $this->post(route('workspace.select'), ['branch_id' => $second])->assertRedirect($page)->assertSessionHas('workspace_branch', $second);
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $inertia) => $inertia->where('pageWaiting', false));
        $this->post(route('workspace.select'), ['branch_id' => $first])->assertRedirect(route('dashboard'));
    }

    public function test_already_signed_in_suspended_account_is_denied_workspace(): void
    {
        $this->actingAs(User::factory()->create(['status' => 'suspended']))
            ->get(route('dashboard'))->assertForbidden();
    }

    private function tenant(string $slug, string $status = 'active'): int
    {
        return DB::table('tenants')->insertGetId([
            'slug' => $slug,
            'name_bn' => $slug,
            'business_type' => 'studio',
            'status' => $status,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function branch(int $tenant, string $code, bool $archived = false): int
    {
        return DB::table('branches')->insertGetId([
            'tenant_id' => $tenant,
            'code' => $code,
            'name_bn' => $code,
            'archived_at' => $archived ? now() : null,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function grant(User $user, int $tenant, ?int $branch = null, string $status = 'active'): void
    {
        DB::table('memberships')->insert([
            'tenant_id' => $tenant,
            'user_id' => $user->id,
            'branch_id' => $branch,
            'all_branches' => $branch === null,
            'status' => $status,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }
}
