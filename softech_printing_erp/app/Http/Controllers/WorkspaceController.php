<?php

namespace App\Http\Controllers;

use App\Http\Middleware\EnsureBranchChosen;
use App\ServiceSelection;
use App\ShopDashboard;
use App\ShopMenu;
use App\ShopSettings;
use App\SubscriptionAccess;
use App\VoterSlipRequests;
use App\WorkspaceAccess;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class WorkspaceController extends Controller
{
    public function show(Request $request): Response|RedirectResponse
    {
        if (ShopMenu::platformOnly($request->user())) {
            return to_route('admin.home');
        }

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
        // With one branch there is nothing to choose.
        if ($selectedBranch === null && $branches->count() === 1) {
            $selectedBranch = (int) $branches->first()->id;
            $request->session()->put('workspace_branch', $selectedBranch);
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

        // Every reason a shop of theirs is closed to this person: the shop's own state, or their access to it.
        $blockedShops = DB::table('memberships')->join('tenants', 'tenants.id', '=', 'memberships.tenant_id')
            ->where('memberships.user_id', $request->user()->getKey())
            ->where(fn (Builder $query) => $query
                ->where(fn (Builder $shop) => $shop->where('memberships.status', 'active')->whereIn('tenants.status', ['pending', 'suspended', 'archived']))
                ->orWhere(fn (Builder $mine) => $mine->where('memberships.status', 'suspended')->where('tenants.status', 'active')))
            ->orderBy('tenants.id')->limit(10)
            ->get(['tenants.slug', 'tenants.name_bn', 'tenants.name_en', 'tenants.status', 'memberships.status as access'])
            ->map(fn (object $shop): array => [
                'slug' => $shop->slug, 'name_bn' => $shop->name_bn, 'name_en' => $shop->name_en,
                'status' => $shop->access === 'suspended' ? 'access_stopped' : $shop->status,
                'url' => $shop->status === 'pending' ? route('shops.registration.show', $shop->slug) : null,
            ]);

        return Inertia::render('Workspace', [
            'branches' => $branches,
            'blockedShops' => $blockedShops,
            'selectedBranch' => $selectedBranch,
            'pageWaiting' => $selectedBranch === null && $request->session()->has(EnsureBranchChosen::RETURN_TO),
            'planNotice' => $workspace !== null && ! $access['hasPlan'] ? $this->planNotice($workspace, $isOwner) : null,
            // Asked for and paid from the dashboard itself. It needs a running package.
            'voterSlip' => $isOwner && $access['hasPlan'] ? VoterSlipRequests::card($workspace) : null,
            'firstServiceUrl' => $salesRole || $canWorkOnJobs ? ServiceSelection::firstServiceUrl($request, $workspace) : null,
            'shopOverview' => $workspace === null ? null : ShopSettings::overview($workspace),
            'supportAnswered' => $isOwner ? DB::table('support_tickets')->where('tenant_id', $workspace->tenant_id)->where('state', 'answered')->count() : null,
            'today' => $salesRole || $canWorkOnJobs ? ShopDashboard::today($workspace, $salesRole, $canWorkOnJobs) : null,
            'recentJobs' => $canWorkOnJobs ? ShopDashboard::recentJobs($workspace) : [],
            'invitations' => $invitations,
        ]);
    }

    /**
     * Why nothing can be done in a shop that has no running plan: it ran out, or there never was one.
     *
     * @return array{endedAt: ?string, startsAt: ?string, renewUrl: ?string}
     */
    private function planNotice(object $workspace, bool $isOwner): array
    {
        $last = SubscriptionAccess::lapsed((int) $workspace->tenant_id);
        $next = SubscriptionAccess::scheduled((int) $workspace->tenant_id);

        return [
            'endedAt' => $last === null ? null : Carbon::parse($last->ends_at, 'UTC')->toIso8601String(),
            'startsAt' => $next === null ? null : Carbon::parse($next->starts_at, 'UTC')->toIso8601String(),
            'renewUrl' => ! $isOwner ? null : ($last === null ? route('subscription.show') : route('subscription.billing.show', $workspace->slug)),
        ];
    }

    public function select(Request $request): RedirectResponse
    {
        $branchId = (int) $request->validate(['branch_id' => ['required', 'integer', 'min:1']])['branch_id'];
        abort_unless(WorkspaceAccess::branches($request->user())->where('branches.id', $branchId)->exists(), 404);

        $request->session()->put('workspace_branch', $branchId);
        // The page that was asked for before there was a branch to open it in.
        $wanted = $request->session()->pull(EnsureBranchChosen::RETURN_TO);

        return is_string($wanted) ? redirect($wanted) : to_route('dashboard');
    }
}
