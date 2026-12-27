<?php

namespace App\Http\Controllers;

use App\ShopDashboard;
use App\ShopMenu;
use App\ShopSettings;
use App\WorkspaceAccess;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class WorkspaceController extends Controller
{
    public function show(Request $request): Response
    {
        $branches = WorkspaceAccess::branches($request->user())->orderBy('tenants.name_bn')->orderBy('branches.code')->get([
            'branches.id',
            'branches.name_bn as branch_bn',
            'branches.name_en as branch_en',
            'tenants.name_bn as shop_bn',
            'tenants.name_en as shop_en',
        ]);

        $selectedBranch = $request->session()->get('workspace_branch');
        if ($selectedBranch !== null && ! $branches->contains('id', $selectedBranch)) {
            $request->session()->forget('workspace_branch');
            $selectedBranch = null;
        }

        $access = ShopMenu::access($request, $request->user());
        $workspace = $access['workspace'];
        $isOwner = $access['isOwner'];
        $salesRole = $access['salesRole'];
        $canWorkOnJobs = $access['canWorkOnJobs'];
        $invitations = DB::table('memberships')->join('tenants', 'tenants.id', '=', 'memberships.tenant_id')
            ->leftJoin('branches', function (JoinClause $join): void {
                $join->on('branches.id', '=', 'memberships.branch_id')->on('branches.tenant_id', '=', 'memberships.tenant_id');
            })->where('memberships.user_id', $request->user()->getKey())
            ->where('memberships.status', 'invited')->where('tenants.status', 'active')
            ->orderBy('memberships.id')->limit(10)
            ->get(['memberships.id', 'memberships.tenant_id', 'tenants.name_bn', 'tenants.name_en', 'branches.name_bn as branch_bn', 'branches.name_en as branch_en']);
        $invitedRoles = $invitations->isEmpty() ? collect() : DB::table('model_has_roles')->join('roles', 'roles.id', '=', 'model_has_roles.role_id')
            ->where('model_has_roles.model_type', $request->user()->getMorphClass())
            ->where('model_has_roles.model_id', $request->user()->getKey())
            ->whereIn('model_has_roles.tenant_id', $invitations->pluck('tenant_id'))
            ->where('roles.guard_name', 'web')->pluck('roles.name', 'model_has_roles.tenant_id');
        $invitations = $invitations->map(fn (object $invite): array => [
            ...collect((array) $invite)->except('tenant_id'),
            'role' => $invitedRoles[$invite->tenant_id] ?? null,
            'acceptUrl' => route('manage.invitations.respond', [$invite->id, 'accept']),
            'declineUrl' => route('manage.invitations.respond', [$invite->id, 'decline']),
        ]);

        $blockedShops = DB::table('memberships')->join('tenants', 'tenants.id', '=', 'memberships.tenant_id')
            ->where('memberships.user_id', $request->user()->getKey())
            ->where('memberships.status', 'active')
            ->whereIn('tenants.status', ['suspended', 'archived'])
            ->orderBy('tenants.id')->limit(10)
            ->get(['tenants.slug', 'tenants.name_bn', 'tenants.name_en', 'tenants.status']);

        return Inertia::render('Workspace', [
            'branches' => $branches,
            'blockedShops' => $blockedShops,
            'selectedBranch' => $selectedBranch,
            'shopOverview' => $workspace === null ? null : ShopSettings::overview($workspace),
            'supportAnswered' => $isOwner ? DB::table('support_tickets')->where('tenant_id', $workspace->tenant_id)->where('state', 'answered')->count() : null,
            'today' => $salesRole || $canWorkOnJobs ? ShopDashboard::today($workspace, $salesRole, $canWorkOnJobs) : null,
            'recentJobs' => $canWorkOnJobs ? ShopDashboard::recentJobs($workspace) : [],
            'invitations' => $invitations,
        ]);
    }

    public function select(Request $request): RedirectResponse
    {
        $branchId = (int) $request->validate(['branch_id' => ['required', 'integer', 'min:1']])['branch_id'];
        abort_unless(WorkspaceAccess::branches($request->user())->where('branches.id', $branchId)->exists(), 404);

        $request->session()->put('workspace_branch', $branchId);

        return to_route('dashboard');
    }
}
