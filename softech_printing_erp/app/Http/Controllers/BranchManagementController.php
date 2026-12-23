<?php

namespace App\Http\Controllers;

use App\BranchManagement;
use App\Http\Requests\SaveBranchRequest;
use App\ShopManagementAccess;
use App\SubscriptionAccess;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class BranchManagementController extends Controller
{
    public function index(Request $request): Response
    {
        $workspace = ShopManagementAccess::authorize($request, ownerOnly: false);
        $archived = $workspace->isOwner && $request->query('status') === 'archived';
        $canEdit = ShopManagementAccess::canEditBranch($request->user(), $workspace);
        $branches = ShopManagementAccess::branches($request->user(), $workspace);
        $branches = ($archived ? $branches->whereNotNull('archived_at') : $branches->whereNull('archived_at'))
            ->orderBy('code')->paginate(25, ['id', 'name_bn', 'name_en', 'address', 'phone', 'code', 'status'])
            ->appends($archived ? ['status' => 'archived'] : []);

        return Inertia::render('ShopBranches', [
            'branches' => $branches->through(fn (object $branch): array => [
                ...(array) $branch,
                'editUrl' => $canEdit && ! $archived ? route('manage.branches.edit', [$workspace->slug, $branch->id]) : null,
                'stateUrl' => $workspace->isOwner && $branch->code !== 'MAIN'
                    ? route('manage.branches.state', [$workspace->slug, $branch->id, $archived ? 'restore' : 'archive']) : null,
            ]),
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en],
            'createUrl' => $workspace->isOwner && ! $archived ? route('manage.branches.create', $workspace->slug) : null,
            'indexUrl' => route('manage.branches.index', $workspace->slug),
            'staffUrl' => $workspace->isOwner ? route('manage.staff.index', $workspace->slug) : null,
            'settingsUrl' => $workspace->isOwner ? route('manage.settings.edit', $workspace->slug) : null,
            'archivedUrl' => $workspace->isOwner ? route('manage.branches.index', ['shop' => $workspace->slug, 'status' => 'archived']) : null,
            'archived' => $archived,
            'remaining' => $workspace->isOwner
                ? max(0, SubscriptionAccess::limit($workspace->term, 'branch_limit') - SubscriptionAccess::branchCount($workspace->tenant_id))
                : null,
        ]);
    }

    public function form(Request $request): Response
    {
        $id = $request->route('branch');
        $workspace = ShopManagementAccess::authorize($request, ownerOnly: $id === null);
        abort_unless(ShopManagementAccess::canEditBranch($request->user(), $workspace), 403);
        $branch = $id === null ? null : ShopManagementAccess::branches($request->user(), $workspace)->whereNull('archived_at')
            ->where('id', $id)->firstOrFail(['code', 'name_bn', 'name_en', 'address', 'phone']);

        return Inertia::render('ShopBranchForm', [
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en],
            'branch' => $branch,
            'saveUrl' => $id === null ? route('manage.branches.store', $workspace->slug) : route('manage.branches.update', [$workspace->slug, $id]),
            'indexUrl' => route('manage.branches.index', $workspace->slug),
        ]);
    }

    public function save(SaveBranchRequest $request): RedirectResponse
    {
        $id = $request->route('branch');
        BranchManagement::save($request, $id === null ? null : (int) $id);

        return to_route('manage.branches.index', $request->route('shop'))->with('status', __('shop_management.saved'));
    }

    public function state(Request $request): RedirectResponse
    {
        $id = (int) $request->route('branch');
        $archive = $request->route('action') === 'archive';
        BranchManagement::archive($request, $id, $archive);

        if ($archive && $request->session()->get('workspace_branch') === $id) {
            $request->session()->forget('workspace_branch');

            return to_route('dashboard')->with('status', __('shop_management.saved'));
        }

        return to_route('manage.branches.index', ['shop' => $request->route('shop'), ...($archive ? [] : ['status' => 'archived'])])
            ->with('status', __('shop_management.saved'));
    }
}
