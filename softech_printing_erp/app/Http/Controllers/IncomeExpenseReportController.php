<?php

namespace App\Http\Controllers;

use App\Cashbook;
use App\IncomeExpenseReport;
use App\ShopExpenses;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class IncomeExpenseReportController extends Controller
{
    public function __invoke(Request $request): Response|RedirectResponse
    {
        $workspace = $request->attributes->get('salesWorkspace');
        abort_unless(ShopExpenses::canManage($request->user(), $workspace->tenant_id), 403);

        $now = now(Cashbook::TIMEZONE);
        $today = $now->toDateString();
        $from = $request->query('from', $now->startOfMonth()->toDateString());
        $to = $request->query('to', $today);
        $validator = IncomeExpenseReport::periodValidator($from, $to);
        if ($validator->fails()) {
            return to_route('reports.income-expense')->withErrors($validator);
        }

        return Inertia::render('IncomeExpenseReport', [
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en, 'branch_bn' => $workspace->branch_bn, 'branch_en' => $workspace->branch_en],
            'from' => $from, 'to' => $to, 'today' => $today, 'reportUrl' => route('reports.income-expense'),
            'excelUrl' => route('exports.income-expense.xlsx', ['from' => $from, 'to' => $to]),
            ...IncomeExpenseReport::forPeriod($workspace, $from, $to),
        ]);
    }
}
