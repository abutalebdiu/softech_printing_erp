<?php

namespace App\Http\Controllers;

use App\Http\Requests\SaveShopSettingsRequest;
use App\Http\Requests\UploadShopLogoRequest;
use App\ShopManagementAccess;
use App\ShopSettings;
use App\WorkspaceAccess;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class ShopSettingsController extends Controller
{
    public function edit(Request $request): Response
    {
        $workspace = ShopManagementAccess::authorize($request, ownerOnly: true);
        $tenant = DB::table('tenants')->where('id', $workspace->tenant_id)->first(['name_bn', 'name_en', 'business_type', 'settings']);
        $slug = $workspace->slug;
        $logo = ShopSettings::decode($tenant->settings)['branding']['logo_file_id'] ?? null;

        return Inertia::render('ShopSettings', [
            'shop' => ['name_bn' => $tenant->name_bn, 'name_en' => $tenant->name_en],
            'settings' => ShopSettings::form($tenant),
            'suggestedCards' => ShopSettings::suggestedCardsByType(),
            'logoUrl' => is_int($logo) ? route('manage.logo', $slug).'?v='.$logo : null,
            'logoSaveUrl' => route('manage.settings.logo', $slug),
            'logoRemoveUrl' => route('manage.settings.logo.remove', $slug),
            'starter' => ShopSettings::starterCategories($workspace->tenant_id, $tenant->business_type),
            'saveUrl' => route('manage.settings.update', $slug),
            'starterUrl' => route('manage.settings.starter', $slug),
            'branchUrl' => route('manage.branches.index', $slug),
            'catalogUrl' => route('catalog.categories.index', $slug),
            'dataUrl' => route('manage.data', $slug),
        ]);
    }

    public function update(SaveShopSettingsRequest $request): RedirectResponse
    {
        ShopSettings::save($request);

        return to_route('manage.settings.edit', $request->route('shop'))->with('status', __('shop_management.saved'));
    }

    public function uploadLogo(UploadShopLogoRequest $request): RedirectResponse
    {
        ShopSettings::storeLogo($request, $request->file('logo'));

        return to_route('manage.settings.edit', $request->route('shop'))->with('status', __('shop_management.logo_saved'));
    }

    public function removeLogo(Request $request): RedirectResponse
    {
        ShopManagementAccess::authorize($request, ownerOnly: true);
        ShopSettings::removeLogo($request);

        return to_route('manage.settings.edit', $request->route('shop'))->with('status', __('shop_management.logo_removed'));
    }

    public function addStarterCategories(Request $request): RedirectResponse
    {
        ShopManagementAccess::authorize($request, ownerOnly: true);
        $added = ShopSettings::addStarterCategories($request);

        return to_route('manage.settings.edit', $request->route('shop'))->with('status', $added === 0
            ? __('shop_management.starter_none')
            : trans_choice('shop_management.starter_added', $added, ['count' => $added]));
    }

    /** Sends the shop's logo to a signed-in member of that shop. It is never public. */
    public function logo(Request $request): HttpResponse
    {
        $workspace = WorkspaceAccess::selected($request);
        abort_unless($workspace !== null && $workspace->slug === $request->route('shop'), 404);
        $logo = ShopSettings::logo($workspace->tenant_id);
        abort_if($logo === null, 404);

        return response($logo[0], 200, [
            'Content-Type' => 'image/png',
            'Cache-Control' => 'private, max-age=3600',
            'ETag' => '"'.$logo[1].'"',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "default-src 'none'; sandbox",
        ]);
    }
}
