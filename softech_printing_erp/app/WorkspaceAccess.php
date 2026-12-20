<?php

namespace App;

use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class WorkspaceAccess
{
    public static function branches(User $user): Builder
    {
        return DB::table('memberships')
            ->join('tenants', 'tenants.id', '=', 'memberships.tenant_id')
            ->join('branches', function (JoinClause $join): void {
                $join->on('branches.tenant_id', '=', 'memberships.tenant_id')
                    ->where(function (Builder $scope): void {
                        $scope->where('memberships.all_branches', true)
                            ->orWhereColumn('branches.id', 'memberships.branch_id');
                    });
            })
            ->where('memberships.user_id', $user->getAuthIdentifier())
            ->where('memberships.status', 'active')
            ->where('tenants.status', 'active')
            ->where('branches.status', 'active')
            ->whereNull('branches.archived_at');
    }

    public static function selected(Request $request): ?object
    {
        $branchId = $request->session()->get('workspace_branch');

        if (! is_int($branchId) || $branchId < 1) {
            return null;
        }

        return self::branches($request->user())->where('branches.id', $branchId)->first([
            'branches.id as branch_id', 'tenants.id as tenant_id', 'tenants.slug', 'tenants.name_bn', 'tenants.name_en',
            'branches.name_bn as branch_bn', 'branches.name_en as branch_en',
        ]);
    }

    public static function ownedShops(User $user): Builder
    {
        return DB::table('tenants')
            ->join('memberships', 'memberships.tenant_id', '=', 'tenants.id')
            ->join('model_has_roles', function (JoinClause $join) use ($user): void {
                $join->on('model_has_roles.tenant_id', '=', 'memberships.tenant_id')
                    ->on('model_has_roles.model_id', '=', 'memberships.user_id')
                    ->where('model_has_roles.model_type', $user->getMorphClass());
            })
            ->join('roles', function (JoinClause $join): void {
                $join->on('roles.id', '=', 'model_has_roles.role_id')
                    ->on('roles.tenant_id', '=', 'memberships.tenant_id');
            })
            ->where('memberships.user_id', $user->getKey())
            ->where('memberships.status', 'active')
            ->where('roles.name', TenantRoles::OWNER)
            ->where('roles.guard_name', 'web');
    }
}
