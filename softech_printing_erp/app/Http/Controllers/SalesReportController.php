<?php

namespace App\Http\Controllers;

use App\Cashbook;
use App\SalesReports;
use App\ShopExpenses;
use App\ShopMenu;
use App\WhatsAppLink;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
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
        $validator = SalesReports::periodValidator($from, $to);
        if ($validator->fails()) {
            return to_route('reports.sales')->withErrors($validator);
        }

        return Inertia::render('SalesReport', [
            'shop' => $this->shop($workspace),
            'from' => $from, 'to' => $to, 'today' => $today, 'reportUrl' => route('reports.sales'), 'maxDays' => SalesReports::MAX_DAYS,
            'excelUrl' => ShopExpenses::canManage($request->user(), $workspace->tenant_id) ? route('exports.sales.xlsx', ['from' => $from, 'to' => $to]) : null,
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
        // Counted by the message first, then cut: the row's total still holds every bill.
        $dues['rows'] = array_map(fn (array $row): array => [
            ...$row,
            'invoices' => array_slice($row['invoices'], 0, SalesReports::DUES_BILLS),
            'moreBills' => max(0, count($row['invoices']) - SalesReports::DUES_BILLS),
        ], WhatsAppLink::dues($workspace, $request->user(), $dues['rows']));
        $url = fn (int $page): string => route('reports.dues', ['page' => $page]);

        return Inertia::render('DuesReport', [
            'shop' => $this->shop($workspace),
            'today' => now(Cashbook::TIMEZONE)->toDateString(), 'limit' => SalesReports::DUES_LIMIT,
            'allDueUrl' => route('invoices.index', ['due' => 1]),
            'exportUrl' => ShopExpenses::canManage($request->user(), $workspace->tenant_id) ? route('exports.dues') : null,
            'excelUrl' => ShopExpenses::canManage($request->user(), $workspace->tenant_id) ? route('exports.dues.xlsx') : null,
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
