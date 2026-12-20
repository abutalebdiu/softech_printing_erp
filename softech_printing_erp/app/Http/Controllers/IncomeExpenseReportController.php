<?php

namespace App\Http\Controllers;

use App\Cashbook;
use App\IncomeExpenseReport;
use App\ShopExpenses;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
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
        $rules = ['bail', 'required', 'date_format:Y-m-d', 'before_or_equal:'.$today];
        $validator = Validator::make(['from' => $from, 'to' => $to], ['from' => [...$rules, 'after_or_equal:1000-01-01'], 'to' => [...$rules, 'after_or_equal:from']], [
            'to.after_or_equal' => __('income_expense.date_order'),
        ], __('income_expense.fields'));
        if ($validator->fails()) {
            return to_route('reports.income-expense')->withErrors($validator);
        }

        return Inertia::render('IncomeExpenseReport', [
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en, 'branch_bn' => $workspace->branch_bn, 'branch_en' => $workspace->branch_en],
            'from' => $from, 'to' => $to, 'today' => $today, 'reportUrl' => route('reports.income-expense'),
            ...IncomeExpenseReport::forPeriod($workspace, $from, $to),
        ]);
    }
}
