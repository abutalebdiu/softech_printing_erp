<?php

namespace App\Http\Controllers;

use App\BdLocations;
use App\ListQuery;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

/** Registered accounts and where they are from. Only shop reviewers reach it, after the second factor. */
class PlatformCustomerController extends Controller
{
    public function __invoke(Request $request): Response
    {
        $term = ListQuery::term($request);
        $order = ListQuery::sort($request, ['registered' => 'desc', 'name' => 'asc'], 'registered');
        $districtId = in_array($request->integer('district'), BdLocations::districtIds(), true) ? $request->integer('district') : null;
        $upazilaId = $districtId !== null && in_array($request->integer('upazila'), BdLocations::areaIds($districtId), true)
            ? $request->integer('upazila') : null;

        $customers = ListQuery::contains(DB::table('users'), $term, ['users.name', 'users.email', 'users.phone', 'users.address'])
            ->leftJoin('districts', 'districts.id', '=', 'users.district_id')
            ->leftJoin('upazilas', 'upazilas.id', '=', 'users.upazila_id')
            ->when($districtId !== null, fn (Builder $query) => $query->where('users.district_id', $districtId))
            ->when($upazilaId !== null, fn (Builder $query) => $query->where('users.upazila_id', $upazilaId))
            ->orderBy($order['sort'] === 'name' ? 'users.name' : 'users.created_at', $order['dir'])
            ->orderBy('users.id', $order['dir'])
            ->paginate(20, [
                'users.id', 'users.name', 'users.email', 'users.phone', 'users.address', 'users.created_at',
                'districts.name_bn as district_bn', 'districts.name_en as district_en',
                'upazilas.name_bn as upazila_bn', 'upazilas.name_en as upazila_en',
            ])
            ->withQueryString();

        return Inertia::render('PlatformCustomers', [
            'customers' => $customers,
            'query' => ['q' => $term, ...$order],
            'filters' => ['district' => $districtId, 'upazila' => $upazilaId],
            'locations' => BdLocations::all(),
            'districtCounts' => DB::table('users')->join('districts', 'districts.id', '=', 'users.district_id')
                ->groupBy('districts.id', 'districts.name_bn', 'districts.name_en')
                ->orderByRaw('COUNT(*) DESC')->orderBy('districts.id')->limit(10)
                ->get(['districts.id', 'districts.name_bn as bn', 'districts.name_en as en', DB::raw('COUNT(*) as total')]),
        ]);
    }
}
