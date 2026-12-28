<?php

namespace App\Http\Controllers;

use App\AuditLog;
use App\Cashbook;
use App\IncomeExpenseReport;
use App\ReportWorkbooks;
use App\SalesExports;
use App\SalesReports;
use App\ShopExpenses;
use App\Xlsx;
use Closure;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** CSV and Excel downloads of the selected branch's money reports, for the people who look after its money. */
class SalesExportController extends Controller
{
    public function invoices(Request $request): StreamedResponse
    {
        return $this->download($request, 'invoices');
    }

    public function dues(Request $request): StreamedResponse
    {
        return $this->download($request, 'dues');
    }

    public function invoicesExcel(Request $request): StreamedResponse
    {
        $workspace = $this->workspace($request);
        $withPhones = SalesReports::maySeePhones($request->user(), (int) $workspace->tenant_id);

        return $this->excel($request, $workspace, ['report' => 'invoices'], 'invoices-'.Cashbook::today(),
            fn (): string => ReportWorkbooks::invoices($workspace, $withPhones));
    }

    public function duesExcel(Request $request): StreamedResponse
    {
        $workspace = $this->workspace($request);
        $withPhones = SalesReports::maySeePhones($request->user(), (int) $workspace->tenant_id);

        return $this->excel($request, $workspace, ['report' => 'dues'], 'dues-'.Cashbook::today(),
            fn (): string => ReportWorkbooks::dues($workspace, $withPhones));
    }

    public function salesExcel(Request $request): StreamedResponse|RedirectResponse
    {
        $workspace = $this->workspace($request);
        $from = $request->query('from', Cashbook::today());
        $to = $request->query('to', Cashbook::today());
        $validator = SalesReports::periodValidator($from, $to);
        if ($validator->fails()) {
            return to_route('reports.sales')->withErrors($validator);
        }

        return $this->excel($request, $workspace, ['report' => 'sales', 'from' => $from, 'to' => $to], 'sales-'.$from.'-to-'.$to,
            fn (): string => ReportWorkbooks::sales($workspace, $from, $to));
    }

    public function incomeExpenseExcel(Request $request): StreamedResponse|RedirectResponse
    {
        $workspace = $this->workspace($request);
        $from = $request->query('from', now(Cashbook::TIMEZONE)->startOfMonth()->toDateString());
        $to = $request->query('to', Cashbook::today());
        $validator = IncomeExpenseReport::periodValidator($from, $to);
        if ($validator->fails()) {
            return to_route('reports.income-expense')->withErrors($validator);
        }

        return $this->excel($request, $workspace, ['report' => 'income_expense', 'from' => $from, 'to' => $to], 'income-expense-'.$from.'-to-'.$to,
            fn (): string => ReportWorkbooks::incomeExpense($workspace, $from, $to));
    }

    public function cashbookExcel(Request $request): StreamedResponse|RedirectResponse
    {
        $workspace = $this->workspace($request);
        $date = $request->query('date', Cashbook::today());
        $validator = Cashbook::dateValidator($date);
        if ($validator->fails()) {
            return to_route('cashbook.index')->withErrors($validator);
        }

        return $this->excel($request, $workspace, ['report' => 'cashbook', 'date' => $date], 'cashbook-'.$date,
            fn (): string => ReportWorkbooks::cashbook($workspace, $date));
    }

    /** The selected shop and branch, for someone who may take its money records away in bulk. */
    private function workspace(Request $request): object
    {
        $workspace = $request->attributes->get('salesWorkspace');
        abort_unless(ShopExpenses::canManage($request->user(), $workspace->tenant_id), 403);

        return $workspace;
    }

    private function download(Request $request, string $report): StreamedResponse
    {
        $workspace = $this->workspace($request);
        $withPhones = SalesReports::maySeePhones($request->user(), (int) $workspace->tenant_id);
        $rows = $report === 'dues' ? SalesExports::dues($workspace, $withPhones) : SalesExports::invoices($workspace, $withPhones);
        $this->record($request, $workspace, ['report' => $report]);

        return response()->streamDownload(function () use ($rows): void {
            $file = fopen('php://output', 'wb');
            // Without the byte order mark, Excel reads Bangla as nonsense.
            fwrite($file, "\xEF\xBB\xBF");
            foreach ($rows as $row) {
                fputcsv($file, $row, escape: '');
            }
            fclose($file);
        }, $report.'-'.Cashbook::today().'.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /**
     * The workbook is finished before anything is sent, so a failure gives an error page and not half a file.
     *
     * @param  array<string, string>  $details
     * @param  Closure(): string  $build
     */
    private function excel(Request $request, object $workspace, array $details, string $filename, Closure $build): StreamedResponse
    {
        // One transaction, so that the sheets of a workbook agree with each other.
        $bytes = DB::transaction($build);
        $this->record($request, $workspace, [...$details, 'format' => 'xlsx']);

        return response()->streamDownload(function () use ($bytes): void {
            echo $bytes;
        }, $filename.'.xlsx', ['Content-Type' => Xlsx::MIME]);
    }

    /** @param array<string, string> $details */
    private function record(Request $request, object $workspace, array $details): void
    {
        AuditLog::append('report.exported', 'branch', (int) $workspace->branch_id, (int) $workspace->tenant_id, $request->user()->getKey(), $details);
    }
}
