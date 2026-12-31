<?php

namespace App;

use App\Models\User;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Role;

final class TenantRoles
{
    public const OWNER = 'owner';

    public const STAFF = ['manager', 'operator', 'cashier', 'accountant'];

    public const DOCUMENT_ROLES = [self::OWNER, 'manager', 'operator'];

    public const VIEW_BRANCHES = 'shop.branches.view';

    public const EDIT_BRANCHES = 'shop.branches.edit';

    public static function assignments(int $tenantId, string $modelType): Builder
    {
        return DB::table('model_has_roles')->join('roles', function (JoinClause $join): void {
            $join->on('roles.id', '=', 'model_has_roles.role_id')->on('roles.tenant_id', '=', 'model_has_roles.tenant_id');
        })->where('model_has_roles.tenant_id', $tenantId)->where('model_has_roles.model_type', $modelType)
            ->where('roles.guard_name', 'web');
    }

    /** @return EloquentCollection<int, User> the shop's owners who can sign in to it */
    public static function activeOwners(int $tenantId): EloquentCollection
    {
        return User::query()->where('status', 'active')
            ->whereIn('id', self::assignments($tenantId, (new User)->getMorphClass())
                ->where('roles.name', self::OWNER)->select('model_has_roles.model_id'))
            ->whereIn('id', DB::table('memberships')->where('tenant_id', $tenantId)->where('status', 'active')->select('user_id'))
            ->orderBy('id')->get();
    }

    public static function allows(User $user, int $tenantId, string $permission): bool
    {
        return self::assignments($tenantId, $user->getMorphClass())->where('model_has_roles.model_id', $user->getKey())
            ->join('role_has_permissions', 'role_has_permissions.role_id', '=', 'roles.id')
            ->join('permissions', 'permissions.id', '=', 'role_has_permissions.permission_id')
            ->where('permissions.guard_name', 'web')->where('permissions.name', $permission)->exists();
    }

    public static function canUseDocumentTools(User $user, int $tenantId): bool
    {
        return self::assignments($tenantId, $user->getMorphClass())->where('model_has_roles.model_id', $user->getKey())
            ->whereIn('roles.name', self::DOCUMENT_ROLES)->exists();
    }

    public static function assign(User $user, int $tenantId, ?string $name): void
    {
        $previousTeam = getPermissionsTeamId();
        setPermissionsTeamId($tenantId);
        $user->unsetRelation('roles')->unsetRelation('permissions');

        try {
            if ($name === null) {
                $user->syncRoles([]);

                return;
            }
            $role = Role::query()->firstOrCreate(['tenant_id' => $tenantId, 'name' => $name, 'guard_name' => 'web']);
            if ($role->wasRecentlyCreated && $name === 'manager') {
                $role->syncPermissions([self::VIEW_BRANCHES, self::EDIT_BRANCHES]);
            }
            $user->syncRoles([$role]);
        } finally {
            setPermissionsTeamId($previousTeam);
            $user->unsetRelation('roles')->unsetRelation('permissions');
        }
    }
}
