<?php

namespace App;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class CatalogAccess
{
    public static function entitled(int $tenantId): bool
    {
        return SubscriptionAccess::hasModule(SubscriptionAccess::effective($tenantId), 'M02');
    }

    public static function authorize(Request $request): object
    {
        $workspace = WorkspaceAccess::selected($request);
        abort_unless(
            $workspace !== null && $workspace->slug === $request->route('shop')
            && WorkspaceAccess::ownedShops($request->user())->where('tenants.id', $workspace->tenant_id)->exists(),
            404,
        );
        abort_unless(self::entitled($workspace->tenant_id), 403);

        return $workspace;
    }

    public static function authorizeWrite(Request $request): object
    {
        $workspace = $request->attributes->get('catalogWorkspace');
        $actor = User::query()->lockForUpdate()->findOrFail($request->user()->getKey());
        abort_unless($actor->status === 'active' && $actor->hasVerifiedEmail(), 403);
        DB::table('tenants')->where('id', $workspace->tenant_id)->lockForUpdate()->firstOrFail();

        return self::authorize($request);
    }
}
