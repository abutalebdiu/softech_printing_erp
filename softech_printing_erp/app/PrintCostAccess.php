<?php

namespace App;

use App\Models\User;
use Illuminate\Support\Facades\DB;

/** Who may price a print job and who may change the prices (M23). */
final class PrintCostAccess
{
    /** The people at the counter who give customers a price. */
    public const QUOTE_ROLES = [TenantRoles::OWNER, 'manager', 'operator', 'cashier'];

    public static function canQuote(User $user, int $tenant): bool
    {
        return TenantRoles::assignments($tenant, $user->getMorphClass())->where('model_has_roles.model_id', $user->getKey())
            ->whereIn('roles.name', self::QUOTE_ROLES)->exists();
    }

    public static function canManage(User $user, int $tenant): bool
    {
        return ServiceJobs::canManage($user, $tenant);
    }

    /**
     * Locks the person, the shop and the branch for a change and checks again that they may make it, so that a
     * suspended person, a closed shop or a plan that has lapsed cannot finish a request that began earlier.
     */
    public static function lock(object $workspace, User $actor, bool $manage): void
    {
        $user = User::query()->lockForUpdate()->findOrFail($actor->getKey());
        abort_unless($user->status === 'active' && $user->hasVerifiedEmail(), 403);
        DB::table('tenants')->where('id', $workspace->tenant_id)->where('status', 'active')->lockForUpdate()->firstOrFail();
        abort_unless(WorkspaceAccess::branches($user)->where('branches.id', $workspace->branch_id)->exists(), 404);
        abort_unless(
            ($manage ? self::canManage($user, $workspace->tenant_id) : self::canQuote($user, $workspace->tenant_id))
            && SubscriptionAccess::hasModule(SubscriptionAccess::effective($workspace->tenant_id), 'M23'),
            403,
        );
    }
}
