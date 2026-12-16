<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class TenantFoundationSchemaTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_one_user_can_have_different_branch_scopes_in_different_tenants(): void
    {
        $tenant = $this->createTenant('shop-one');
        $otherTenant = $this->createTenant('shop-two');
        $branch = $this->createBranch($tenant);
        $this->createBranch($otherTenant);
        $user = User::factory()->create();

        $this->createMembership($tenant, $user->id, $branch, false);
        $this->createMembership($otherTenant, $user->id, null, true);

        $this->assertDatabaseHas('tenants', ['id' => $tenant, 'name_bn' => 'ডেমো দোকান']);
        $this->assertDatabaseHas('memberships', [
            'tenant_id' => $tenant,
            'user_id' => $user->id,
            'branch_id' => $branch,
            'all_branches' => false,
        ]);
        $this->assertDatabaseHas('memberships', [
            'tenant_id' => $otherTenant,
            'user_id' => $user->id,
            'branch_id' => null,
            'all_branches' => true,
        ]);
    }

    public function test_membership_cannot_reference_a_branch_from_another_tenant(): void
    {
        $tenant = $this->createTenant('shop-one');
        $otherBranch = $this->createBranch($this->createTenant('shop-two'));
        $user = User::factory()->create();

        $this->expectException(QueryException::class);

        $this->createMembership($tenant, $user->id, $otherBranch, false);
    }

    #[DataProvider('invalidBranchScopes')]
    public function test_membership_rejects_conflicting_branch_scope(bool $allBranches): void
    {
        $tenant = $this->createTenant('shop-one');
        $user = User::factory()->create();
        $branch = $allBranches ? $this->createBranch($tenant) : null;

        $this->expectException(QueryException::class);

        $this->createMembership($tenant, $user->id, $branch, $allBranches);
    }

    public static function invalidBranchScopes(): array
    {
        return [
            'single branch scope without a branch' => [false],
            'all branches scope with a branch' => [true],
        ];
    }

    public function test_one_user_cannot_have_two_memberships_in_the_same_tenant(): void
    {
        $tenant = $this->createTenant('shop-one');
        $user = User::factory()->create();
        $branch = $this->createBranch($tenant);
        $this->createMembership($tenant, $user->id, $branch, false);

        $this->expectException(UniqueConstraintViolationException::class);

        $this->createMembership($tenant, $user->id, null, true);
    }

    public function test_branch_code_cannot_be_reused_in_the_same_tenant(): void
    {
        $tenant = $this->createTenant('shop-one');
        $this->createBranch($tenant);

        $this->expectException(UniqueConstraintViolationException::class);

        $this->createBranch($tenant);
    }

    public function test_branch_with_memberships_cannot_be_deleted(): void
    {
        $tenant = $this->createTenant('shop-one');
        $branch = $this->createBranch($tenant);
        $user = User::factory()->create();
        $this->createMembership($tenant, $user->id, $branch, false);

        $this->expectException(QueryException::class);

        DB::table('branches')->where('id', $branch)->delete();
    }

    private function createTenant(string $slug): int
    {
        return DB::table('tenants')->insertGetId([
            'slug' => $slug,
            'name_bn' => 'ডেমো দোকান',
            'business_type' => 'studio',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function createBranch(int $tenant): int
    {
        return DB::table('branches')->insertGetId([
            'tenant_id' => $tenant,
            'code' => 'MAIN',
            'name_bn' => 'প্রধান শাখা',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function createMembership(int $tenant, int $user, ?int $branch, bool $allBranches): void
    {
        DB::table('memberships')->insert([
            'tenant_id' => $tenant,
            'user_id' => $user,
            'branch_id' => $branch,
            'all_branches' => $allBranches,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }
}
