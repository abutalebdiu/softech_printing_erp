<?php

namespace App\Http\Controllers;

use App\Http\Requests\SaveStaffRequest;
use App\ListQuery;
use App\ShopManagementAccess;
use App\StaffManagement;
use App\SubscriptionAccess;
use App\TenantRoles;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class StaffManagementController extends Controller
{
    public function index(Request $request): Response
    {
        $workspace = ShopManagementAccess::authorize($request, ownerOnly: true);
        $term = ListQuery::term($request);
        $order = ListQuery::sort($request, ['added' => 'asc', 'name' => 'asc'], 'added');
        $listing = StaffManagement::members($workspace->tenant_id)->join('users', 'users.id', '=', 'memberships.user_id')
            ->leftJoin('branches', function (JoinClause $join): void {
                $join->on('branches.id', '=', 'memberships.branch_id')->on('branches.tenant_id', '=', 'memberships.tenant_id');
            });
        ListQuery::contains($listing, $term, ['users.name', 'users.email']);
        if ($order['sort'] === 'name') {
            $listing->orderBy('users.name', $order['dir']);
        }
        $members = $listing->orderBy('memberships.id', $order['dir'])->paginate(25, [
            'memberships.id', 'memberships.user_id', 'memberships.status', 'memberships.all_branches',
            'users.name', 'users.email', 'branches.name_bn as branch_bn', 'branches.name_en as branch_en',
        ])->appends(ListQuery::carried($request, $term, $order));
        $roles = TenantRoles::assignments($workspace->tenant_id, $request->user()->getMorphClass())
            ->whereIn('model_has_roles.model_id', $members->getCollection()->pluck('user_id'))
            ->get(['model_has_roles.model_id', 'roles.name'])->groupBy('model_id');

        return Inertia::render('ShopStaff', [
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en],
            'query' => ['q' => $term, ...$order],
            'members' => $members->through(function (object $member) use ($workspace, $roles): array {
                $names = $roles->get($member->user_id, collect())->pluck('name');
                $owner = $names->contains(TenantRoles::OWNER);
                $editUrl = $owner || $member->status === 'revoked' ? null : route('manage.staff.edit', [$workspace->slug, $member->id]);
                $actions = $editUrl === null ? [] : match ($member->status) {
                    'active' => ['suspend', 'revoke'],
                    'suspended' => ['resume', 'revoke'],
                    'invited' => ['revoke'],
                    default => [],
                };

                return [
                    'id' => $member->id, 'name' => $member->name, 'email' => $member->email, 'status' => $member->status,
                    'role' => $owner ? TenantRoles::OWNER : $names->intersect(TenantRoles::STAFF)->first(),
                    'branch' => $member->all_branches ? null : ['name_bn' => $member->branch_bn, 'name_en' => $member->branch_en],
                    'editUrl' => $editUrl,
                    'actions' => array_map(fn (string $action): array => [
                        'name' => $action, 'url' => route('manage.staff.state', [$workspace->slug, $member->id, $action]),
                    ], $actions),
                ];
            }),
            'branchUrl' => route('manage.branches.index', $workspace->slug),
            'settingsUrl' => route('manage.settings.edit', $workspace->slug),
            'indexUrl' => route('manage.staff.index', $workspace->slug),
            'inviteUrl' => route('manage.staff.invite', $workspace->slug),
            'remaining' => max(0, SubscriptionAccess::limit($workspace->term, 'staff_limit') - SubscriptionAccess::staffCount($workspace->tenant_id)),
        ]);
    }

    public function form(Request $request): Response
    {
        $workspace = ShopManagementAccess::authorize($request, ownerOnly: true);
        $id = $request->route('membership');
        $member = null;
        if ($id !== null) {
            $row = StaffManagement::members($workspace->tenant_id)->join('users', 'users.id', '=', 'memberships.user_id')
                ->where('memberships.id', $id)->whereIn('memberships.status', ['active', 'invited', 'suspended'])
                ->firstOrFail(['memberships.user_id', 'memberships.branch_id', 'users.name', 'users.email']);
            $roles = TenantRoles::assignments($workspace->tenant_id, $request->user()->getMorphClass())
                ->where('model_has_roles.model_id', $row->user_id)->pluck('roles.name');
            abort_if($roles->contains(TenantRoles::OWNER), 403);
            $member = ['name' => $row->name, 'email' => $row->email, 'branch_id' => $row->branch_id, 'role' => $roles->intersect(TenantRoles::STAFF)->first()];
        }

        return Inertia::render('ShopStaffForm', [
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en],
            'member' => $member,
            'roles' => TenantRoles::STAFF,
            'branches' => DB::table('branches')->where('tenant_id', $workspace->tenant_id)->where('status', 'active')->whereNull('archived_at')
                ->orderBy('code')->get(['id', 'name_bn', 'name_en']),
            'saveUrl' => $id === null ? route('manage.staff.store', $workspace->slug) : route('manage.staff.update', [$workspace->slug, $id]),
            'indexUrl' => route('manage.staff.index', $workspace->slug),
        ]);
    }

    public function save(SaveStaffRequest $request): RedirectResponse
    {
        $id = $request->route('membership');
        StaffManagement::save($request, $id === null ? null : (int) $id);

        return to_route('manage.staff.index', $request->route('shop'))->with('status', __($id === null ? 'shop_management.invited' : 'shop_management.saved'));
    }

    public function state(Request $request): RedirectResponse
    {
        StaffManagement::transition($request, (int) $request->route('membership'), $request->route('action'));

        return to_route('manage.staff.index', $request->route('shop'))->with('status', __('shop_management.saved'));
    }

    public function respond(Request $request): RedirectResponse
    {
        $accept = $request->route('action') === 'accept';
        StaffManagement::respond($request, (int) $request->route('membership'), $accept);

        return to_route('dashboard')->with('status', __($accept ? 'shop_management.accepted' : 'shop_management.declined'));
    }
}
