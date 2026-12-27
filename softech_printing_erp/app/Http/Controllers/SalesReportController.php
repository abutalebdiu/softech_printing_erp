<?php

namespace App\Http\Controllers;

use App\Cashbook;
use App\SalesReports;
use App\ShopExpenses;
use App\ShopMenu;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Validator;
use Inertia\Inertia;
use Inertia\Response;

class SalesReportController extends Controller
{
    /** What was sold and taken in a period; the default is today. */
    public function sales(Request $request): Response|RedirectResponse
    {
        $workspace = $request->attributes->get('salesWorkspace');
        $today = now(Cashbook::TIMEZONE)->toDateString();
        $from = $request->query('from', $today);
        $to = $request->query('to', $today);
        $rules = ['bail', 'required', 'date_format:Y-m-d', 'before_or_equal:'.$today];
        $validator = Validator::make(['from' => $from, 'to' => $to], ['from' => [...$rules, 'after_or_equal:1000-01-01'], 'to' => [...$rules, 'after_or_equal:from']], [
            'to.after_or_equal' => __('sales_reports.date_order'),
        ], __('sales_reports.fields'))->after(function ($validator) use ($from, $to): void {
            if (! $validator->errors()->isNotEmpty() && Carbon::parse($from)->diffInDays(Carbon::parse($to)) >= SalesReports::MAX_DAYS) {
                $validator->errors()->add('to', __('sales_reports.too_long', ['days' => SalesReports::MAX_DAYS]));
            }
        });
        if ($validator->fails()) {
            return to_route('reports.sales')->withErrors($validator);
        }

        return Inertia::render('SalesReport', [
            'shop' => $this->shop($workspace),
            'from' => $from, 'to' => $to, 'today' => $today, 'reportUrl' => route('reports.sales'), 'maxDays' => SalesReports::MAX_DAYS,
            ...SalesReports::daily($workspace, $from, $to),
        ]);
    }

    /** Who still owes money, with each unpaid bill. */
    public function dues(Request $request): Response
    {
        $workspace = $request->attributes->get('salesWorkspace');
        $canOpenCustomers = ShopMenu::access($request, $request->user())['urls']['customers'] !== null;

        $dues = SalesReports::dues($workspace, SalesReports::maySeePhones($request->user(), (int) $workspace->tenant_id),
            $canOpenCustomers, $request->integer('page', 1));
        $url = fn (int $page): string => route('reports.dues', ['page' => $page]);

        return Inertia::render('DuesReport', [
            'shop' => $this->shop($workspace),
            'today' => now(Cashbook::TIMEZONE)->toDateString(), 'limit' => SalesReports::DUES_LIMIT,
            'exportUrl' => ShopExpenses::canManage($request->user(), $workspace->tenant_id) ? route('exports.dues') : null,
            'prevUrl' => $dues['page'] > 1 ? $url($dues['page'] - 1) : null,
            'nextUrl' => $dues['page'] < $dues['pages'] ? $url($dues['page'] + 1) : null,
            ...$dues,
        ]);
    }

    /** @return array{name_bn: string, name_en: ?string, branch_bn: string, branch_en: ?string} */
    private function shop(object $workspace): array
    {
        return ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en, 'branch_bn' => $workspace->branch_bn, 'branch_en' => $workspace->branch_en];
    }
}
