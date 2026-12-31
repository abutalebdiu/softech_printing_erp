<?php

namespace App\Http\Controllers;

use App\BdLocations;
use App\ListQuery;
use App\PlatformOptions;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Registered accounts, where they are from and how each stands. Only shop reviewers reach it, after the second factor;
 * the buttons on an account are the platform owner's (PlatformUserController).
 */
class PlatformCustomerController extends Controller
{
    public function __invoke(Request $request): Response
    {
        $term = ListQuery::term($request);
        $order = ListQuery::sort($request, ['registered' => 'desc', 'name' => 'asc'], 'registered');
        $districtId = in_array($request->integer('district'), BdLocations::districtIds(), true) ? $request->integer('district') : null;
        $upazilaId = $districtId !== null && in_array($request->integer('upazila'), BdLocations::areaIds($districtId), true)
            ? $request->integer('upazila') : null;

        $approval = PlatformOptions::requiresUserApproval();
        $state = in_array($request->query('state'), ['waiting', 'unverified', 'suspended'], true) ? $request->query('state') : null;
        // Only the platform's owner acts on an account; a shop reviewer just reads the list.
        $actor = $request->user();
        $manages = $actor->isSuperAdmin();

        $customers = ListQuery::contains(DB::table('users'), $term, ['users.name', 'users.email', 'users.phone', 'users.address'])
            ->leftJoin('districts', 'districts.id', '=', 'users.district_id')
            ->leftJoin('upazilas', 'upazilas.id', '=', 'users.upazila_id')
            ->when($districtId !== null, fn (Builder $query) => $query->where('users.district_id', $districtId))
            ->when($upazilaId !== null, fn (Builder $query) => $query->where('users.upazila_id', $upazilaId))
            ->when($state === 'suspended', fn (Builder $query) => $query->where('users.status', 'suspended'))
            ->when($state === 'unverified', fn (Builder $query) => $query->whereNull('users.email_verified_at'))
            // With approval switched off nobody is waiting, whatever was noted earlier.
            ->when($state === 'waiting', fn (Builder $query) => $approval
                ? $query->where('users.awaiting_approval', true)
                : $query->whereRaw('1 = 0'))
            ->orderBy($order['sort'] === 'name' ? 'users.name' : 'users.created_at', $order['dir'])
            ->orderBy('users.id', $order['dir'])
            ->paginate(20, [
                'users.id', 'users.name', 'users.email', 'users.phone', 'users.address', 'users.created_at',
                'users.status', 'users.email_verified_at', 'users.awaiting_approval', 'users.platform_super_admin',
                'districts.name_bn as district_bn', 'districts.name_en as district_en',
                'upazilas.name_bn as upazila_bn', 'upazilas.name_en as upazila_en',
                'users.platform_shop_reviewer', 'users.platform_plan_manager', 'users.platform_billing_reviewer',
                DB::raw('EXISTS(SELECT 1 FROM memberships WHERE memberships.user_id = users.id) AS has_shop'),
            ])
            ->withQueryString()
            ->through(function (object $user) use ($actor, $approval, $manages): array {
                $suspended = $user->status === 'suspended';
                $verified = $user->email_verified_at !== null;
                $waiting = $approval && (bool) $user->awaiting_approval;
                $actions = array_keys(array_filter([
                    'approve' => $waiting && ! $suspended,
                    'verify-email' => ! $verified,
                    'resend-verification' => ! $verified && ! $suspended,
                    'suspend' => ! $suspended && ! $user->platform_super_admin && $user->id !== $actor->getKey(),
                    'reactivate' => $suspended,
                    // An account with a shop goes when the shop is deleted.
                    'delete' => ! $user->has_shop && ! $user->platform_super_admin && ! $user->platform_shop_reviewer
                        && ! $user->platform_plan_manager && ! $user->platform_billing_reviewer && $user->id !== $actor->getKey(),
                ]));

                return [
                    ...Arr::only((array) $user, [
                        'id', 'name', 'email', 'phone', 'address', 'created_at', 'district_bn', 'district_en', 'upazila_bn', 'upazila_en',
                    ]),
                    'state' => $suspended ? 'suspended' : ($waiting ? 'waiting' : 'active'),
                    'verified' => $verified,
                    'actions' => $manages ? array_map(fn (string $action): array => [
                        'name' => $action,
                        'url' => route('admin.customers.action', [$user->id, $action]),
                    ], $actions) : [],
                ];
            });

        return Inertia::render('PlatformCustomers', [
            'customers' => $customers,
            'query' => ['q' => $term, ...$order],
            'filters' => ['district' => $districtId, 'upazila' => $upazilaId, 'state' => $state],
            'locations' => BdLocations::all(),
            'districtCounts' => DB::table('users')->join('districts', 'districts.id', '=', 'users.district_id')
                ->groupBy('districts.id', 'districts.name_bn', 'districts.name_en')
                ->orderByRaw('COUNT(*) DESC')->orderBy('districts.id')->limit(10)
                ->get(['districts.id', 'districts.name_bn as bn', 'districts.name_en as en', DB::raw('COUNT(*) as total')]),
        ]);
    }
}
