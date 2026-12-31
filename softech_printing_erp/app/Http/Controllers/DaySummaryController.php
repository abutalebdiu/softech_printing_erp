<?php

namespace App\Http\Controllers;

use App\Cashbook;
use App\DaySummary;
use App\ShopExpenses;
use App\WorkspaceAccess;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** One day in figures. The owner sees every branch; others who may see the accounts see the selected one. */
class DaySummaryController extends Controller
{
    public function __invoke(Request $request): Response|RedirectResponse
    {
        $workspace = $request->attributes->get('salesWorkspace');
        abort_unless(ShopExpenses::canManage($request->user(), $workspace->tenant_id), 403);

        $today = Cashbook::today();
        $date = $request->query('date', $today);
        $validator = Cashbook::dateValidator($date);
        if ($validator->fails()) {
            return to_route('reports.day')->withErrors($validator);
        }
        $owner = WorkspaceAccess::ownedShops($request->user())->where('tenants.id', $workspace->tenant_id)->exists();
        $branches = DaySummary::branches((int) $workspace->tenant_id, $owner ? null : (int) $workspace->branch_id);

        return Inertia::render('DaySummary', [
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en, 'branch_bn' => $workspace->branch_bn, 'branch_en' => $workspace->branch_en],
            'date' => $date, 'today' => $today, 'pageUrl' => route('reports.day'), 'duesUrl' => route('reports.dues'),
            ...DaySummary::figures((int) $workspace->tenant_id, $branches, $date),
        ]);
    }
}
