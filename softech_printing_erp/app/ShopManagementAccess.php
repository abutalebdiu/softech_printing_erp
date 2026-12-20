<?php

namespace App;

use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class ShopManagementAccess
{
    public static function authorize(Request $request, bool $ownerOnly): object
    {
        $workspace = WorkspaceAccess::selected($request);
        abort_unless($workspace !== null && $workspace->slug === $request->route('shop'), 404);
        $actor = $request->user();
        $workspace->isOwner = WorkspaceAccess::ownedShops($actor)->where('tenants.id', $workspace->tenant_id)->exists();
        abort_unless(
            $workspace->isOwner || (! $ownerOnly && TenantRoles::allows($actor, $workspace->tenant_id, TenantRoles::VIEW_BRANCHES)),
            403,
        );
        $workspace->term = SubscriptionAccess::effective($workspace->tenant_id);
        abort_unless(SubscriptionAccess::hasModule($workspace->term, 'M02'), 403);

        return $workspace;
    }

    public static function authorizeWrite(Request $request, bool $ownerOnly): object
    {
        $actor = User::query()->lockForUpdate()->findOrFail($request->user()->getKey());
        abort_unless($actor->status === 'active' && $actor->hasVerifiedEmail(), 403);
        DB::table('tenants')->where('slug', $request->route('shop'))->lockForUpdate()->firstOrFail();

        return self::authorize($request, $ownerOnly);
    }

    public static function branches(User $actor, object $workspace): Builder
    {
        return DB::table('branches')->where('tenant_id', $workspace->tenant_id)
            ->when(! $workspace->isOwner, fn (Builder $query): Builder => $query->whereIn('id', WorkspaceAccess::branches($actor)->select('branches.id')));
    }

    public static function canEditBranch(User $actor, object $workspace): bool
    {
        return $workspace->isOwner || TenantRoles::allows($actor, $workspace->tenant_id, TenantRoles::EDIT_BRANCHES);
    }
}
