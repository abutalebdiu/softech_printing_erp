<?php

namespace App\Http\Controllers;

use App\Cashbook;
use App\Http\Requests\SaveServiceCostsRequest;
use App\SalesReports;
use App\ServiceProfit;
use App\ShopExpenses;
use App\WorkspaceAccess;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** The profit of each service in a period, for the selected branch, and what each service costs to make. */
class ServiceProfitController extends Controller
{
    public function index(Request $request): Response|RedirectResponse
    {
        $workspace = $request->attributes->get('salesWorkspace');
        abort_unless(ShopExpenses::canManage($request->user(), $workspace->tenant_id), 403);

        $now = now(Cashbook::TIMEZONE);
        $today = $now->toDateString();
        $from = $request->query('from', $now->startOfMonth()->toDateString());
        $to = $request->query('to', $today);
        $validator = SalesReports::periodValidator($from, $to);
        if ($validator->fails()) {
            return to_route('reports.service-profit')->withErrors($validator);
        }
        // Costs are part of the price list, which only the owner changes.
        $owner = WorkspaceAccess::ownedShops($request->user())->where('tenants.id', $workspace->tenant_id)->exists();

        return Inertia::render('ServiceProfit', [
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en, 'branch_bn' => $workspace->branch_bn, 'branch_en' => $workspace->branch_en],
            'from' => $from, 'to' => $to, 'today' => $today, 'reportUrl' => route('reports.service-profit'),
            'incomeUrl' => route('reports.income-expense'),
            'services' => $owner ? ServiceProfit::costs((int) $workspace->tenant_id) : null,
            'costsUrl' => route('reports.service-profit.costs', ['from' => $from, 'to' => $to]),
            ...ServiceProfit::forPeriod($workspace, $from, $to),
        ]);
    }

    public function costs(SaveServiceCostsRequest $request): RedirectResponse
    {
        ServiceProfit::saveCosts((int) $request->attributes->get('salesWorkspace')->tenant_id, (int) $request->user()->getKey(),
            $request->validated('costs'));

        return to_route('reports.service-profit', $request->query())->with('status', __('service_profit.costs_saved'));
    }
}
