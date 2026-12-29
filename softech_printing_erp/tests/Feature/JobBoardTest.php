<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class JobBoardTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_assignment_choices_require_an_active_account_membership_branch_and_work_role(): void
    {
        [, $tenant, $branch] = $this->shop('board-workers');
        $job = $this->job($tenant, $branch);
        $other = $this->branch($tenant, 'SECOND');
        [, $worker] = $this->member($tenant, $branch, 'operator');
        [, $wide] = $this->member($tenant, null, 'operator');
        [, $wrongBranch] = $this->member($tenant, $other, 'operator');
        [, $cashier] = $this->member($tenant, $branch, 'cashier');
        [, $invited] = $this->member($tenant, $branch, 'operator', membershipStatus: 'invited');
        [, $suspended] = $this->member($tenant, $branch, 'operator', accountStatus: 'suspended');
        [, $unverified] = $this->member($tenant, $branch, 'operator', verified: false);
        $this->withSession(['workspace_branch' => $branch]);
        $available = $this->postJson(route('jobs.assignees', $job), ['term' => ''])->assertOk()->json('entries');
        $this->assertContains($worker, array_column($available, 'id'));
        $this->assertContains($wide, array_column($available, 'id'));
        foreach ([$wrongBranch, $cashier, $invited, $suspended, $unverified] as $unavailable) {
            $this->assertNotContains($unavailable, array_column($available, 'id'));
            $this->post(route('jobs.assignment', $job), ['member_id' => $unavailable, 'version' => 1])->assertSessionHasErrors('assignment');
        }
        $this->assertDatabaseHas('service_jobs', ['id' => $job, 'assigned_membership_id' => null, 'version' => 1]);
    }

    public function test_assigning_and_clearing_staff_are_versioned_and_audited_without_changing_job_status(): void
    {
        [, $tenant, $branch] = $this->shop('board-assign');
        $job = $this->job($tenant, $branch);
        [, $worker] = $this->member($tenant, $branch, 'operator');
        [, $replacement] = $this->member($tenant, $branch, 'manager');
        $detail = route('jobs.show', $job);
        $url = route('jobs.assignment', $job);
        $this->withSession(['workspace_branch' => $branch])->post($url, ['member_id' => $worker, 'version' => 1])->assertRedirect($detail);
        $this->post($url, ['member_id' => $worker, 'version' => 1])->assertRedirect($detail);
        $this->post($url, ['member_id' => $replacement, 'version' => 1])->assertRedirect($detail)->assertSessionHasErrors('assignment');
        $this->assertDatabaseHas('service_jobs', ['id' => $job, 'assigned_membership_id' => $worker, 'version' => 2, 'status' => 'received']);
        $this->get(route('jobs.board'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('columns.0.jobs.data.0.assignee.id', $worker)->where('columns.0.jobs.data.0.assignee.eligible', true));

        DB::table('memberships')->where('id', $worker)->update(['status' => 'suspended']);
        $this->get($detail)->assertInertia(fn (AssertableInertia $page) => $page->where('job.assignee.eligible', false));
        $this->post($url, ['member_id' => null, 'version' => 2])->assertRedirect($detail)->assertSessionHasNoErrors();
        $this->assertDatabaseHas('service_jobs', ['id' => $job, 'assigned_membership_id' => null, 'version' => 3, 'status' => 'received']);
        $this->assertSame(2, DB::table('audit_logs')->where('event_code', 'job.assignment_changed')->count());
        $this->assertDatabaseCount('job_status_logs', 0);
    }

    public function test_managers_can_assign_and_operators_can_move_the_board_but_cannot_assign(): void
    {
        [, $tenant, $branch] = $this->shop('board-roles');
        $job = $this->job($tenant, $branch);
        [$operator, $worker] = $this->member($tenant, $branch, 'operator');
        [$manager] = $this->member($tenant, $branch, 'manager');
        $this->actingAs($operator)->withSession(['workspace_branch' => $branch]);
        $this->post(route('jobs.assignment', $job), ['member_id' => $worker, 'version' => 1])->assertForbidden();
        $this->postJson(route('jobs.assignees', $job), ['term' => ''])->assertForbidden();
        $this->get(route('jobs.show', $job))->assertInertia(fn (AssertableInertia $page) => $page->where('assignment', null));
        $this->actingAs($manager)->post(route('jobs.assignment', $job), ['member_id' => $worker, 'version' => 1])->assertRedirect(route('jobs.show', $job));
        $this->actingAs($operator)->post(route('jobs.board.status', $job), ['status' => 'processing', 'version' => 2])->assertRedirect(route('jobs.board'));
        $this->assertDatabaseHas('service_jobs', ['id' => $job, 'status' => 'processing', 'assigned_membership_id' => $worker, 'version' => 3]);
        $this->assertDatabaseHas('job_status_logs', ['service_job_id' => $job, 'from_status' => 'received', 'to_status' => 'processing']);
    }

    public function test_board_moves_require_entitlement_and_respect_branch_scope_order_and_version(): void
    {
        $board = route('jobs.board');
        $this->get($board)->assertRedirect(route('login'));
        [, $tenant, $branch] = $this->shop('board-moves');
        $job = $this->job($tenant, $branch);
        $otherBranch = $this->branch($tenant, 'SECOND');
        $otherJob = $this->job($tenant, $otherBranch);
        $url = route('jobs.board.status', $job);
        // Two branches and none chosen: the person is sent to choose one.
        $this->get($board)->assertRedirect(route('dashboard'));
        $this->withSession(['workspace_branch' => $branch])->get($board)->assertInertia(fn (AssertableInertia $page) => $page
            ->component('JobBoard', shouldExist: false)->has('columns', 5)->has('columns.0.jobs.data', 1)
            ->where('columns.0.jobs.data.0.id', $job)->where('columns.0.jobs.data.0.next', 'processing')
            ->missing('columns.0.jobs.data.0.notes'));
        $this->post(route('jobs.board.status', $otherJob), ['status' => 'processing', 'version' => 1])->assertNotFound();
        $this->post($url, ['status' => 'ready', 'version' => 1])->assertRedirect($board)->assertSessionHasErrors('status');
        $this->post($url, ['status' => 'processing', 'version' => 1])->assertRedirect($board);
        $this->post($url, ['status' => 'processing', 'version' => 1])->assertRedirect($board);
        $this->post($url, ['status' => 'ready', 'version' => 1])->assertRedirect($board)->assertSessionHasErrors('status');
        $this->assertDatabaseCount('job_status_logs', 1);
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()]);
        $this->get($board)->assertForbidden();
    }

    public function test_assignment_does_not_cross_tenants_or_change_closed_jobs(): void
    {
        [$owner, $tenant, $branch] = $this->shop('board-tenant-a');
        $job = $this->job($tenant, $branch, 'delivered');
        [$otherOwner, $otherTenant, $otherBranch] = $this->shop('board-tenant-b');
        [, $otherWorker] = $this->member($otherTenant, $otherBranch, 'operator');
        [, $ownWorker] = $this->member($tenant, $branch, 'operator');
        $this->actingAs($otherOwner)->withSession(['workspace_branch' => $otherBranch])->post(
            route('jobs.assignment', $job), ['member_id' => $otherWorker, 'version' => 1],
        )->assertNotFound();
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->post(
            route('jobs.assignment', $job), ['member_id' => $ownWorker, 'version' => 1],
        )->assertSessionHasErrors('assignment');
        $this->expectException(QueryException::class);
        DB::table('service_jobs')->where('id', $job)->update(['assigned_membership_id' => $otherWorker]);
    }

    public function test_board_columns_paginate_independently_with_a_bounded_query_count(): void
    {
        [, $tenant, $branch] = $this->shop('board-query');
        $this->withSession(['workspace_branch' => $branch]);
        $this->job($tenant, $branch);
        $count = function (): int {
            DB::enableQueryLog();
            DB::flushQueryLog();
            $this->get(route('jobs.board'))->assertOk();
            $queries = collect(DB::getQueryLog())->filter(fn (array $record): bool => str_contains($record['query'], 'service_jobs'));
            DB::disableQueryLog();

            return $queries->count();
        };
        $this->assertSame(5, $count());
        for ($i = 0; $i < 13; $i++) {
            $this->job($tenant, $branch);
            $this->job($tenant, $branch, 'processing');
        }
        $this->assertSame(5, $count());
        $this->get(route('jobs.board', ['received_page' => 2]))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('columns.0.jobs.data', 2)->has('columns.1.jobs.data', 12)
            ->where('columns.1.jobs.next_page_url', fn (string $url): bool => str_contains($url, 'received_page=2') && str_contains($url, 'processing_page=2')));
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
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00', 'term_days' => 30,
            'branch_limit' => 3, 'staff_limit' => 10, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(3),
            'terms_snapshot' => json_encode(['modules' => ['M12']]), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return [$owner, $tenant, $branch];
    }

    private function branch(int $tenant, string $code): int
    {
        return DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => $code, 'name_bn' => 'অন্য শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    /** @return array{User, int} */
    private function member(int $tenant, ?int $branch, string $role, string $membershipStatus = 'active', string $accountStatus = 'active', bool $verified = true): array
    {
        $user = User::factory()->create(['status' => $accountStatus, 'email_verified_at' => $verified ? now() : null]);
        $membership = DB::table('memberships')->insertGetId([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $user->id, 'all_branches' => $branch === null,
            'status' => $membershipStatus, 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);

        return [$user, $membership];
    }

    private function job(int $tenant, int $branch, string $status = 'received'): int
    {
        $reference = hash('sha256', Str::uuid()->toString());

        return DB::table('service_jobs')->insertGetId([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'job_no' => 'JOB-'.strtoupper(substr($reference, 0, 20)),
            'public_ref' => $reference, 'source' => 'counter', 'status' => $status, 'priority' => 'normal', 'notes' => 'Private fixture note',
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }
}
