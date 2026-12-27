<?php

namespace App\Http\Controllers;

use App\AuditLog;
use App\Cashbook;
use App\SalesExports;
use App\SalesReports;
use App\ShopExpenses;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** CSV downloads of the selected branch's bills and dues, for the people who look after its money. */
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

    private function download(Request $request, string $report): StreamedResponse
    {
        $workspace = $request->attributes->get('salesWorkspace');
        abort_unless(ShopExpenses::canManage($request->user(), $workspace->tenant_id), 403);
        $withPhones = SalesReports::maySeePhones($request->user(), (int) $workspace->tenant_id);
        $rows = $report === 'dues' ? SalesExports::dues($workspace, $withPhones) : SalesExports::invoices($workspace, $withPhones);
        AuditLog::append('report.exported', 'branch', (int) $workspace->branch_id, (int) $workspace->tenant_id, $request->user()->getKey(), ['report' => $report]);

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
}
