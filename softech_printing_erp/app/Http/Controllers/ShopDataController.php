<?php

namespace App\Http\Controllers;

use App\AuditLog;
use App\Cashbook;
use App\ShopDataExport;
use App\WorkspaceAccess;
use App\Xlsx;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * The Excel file of everything a shop wrote down. Its owner may take it, also after the plan has run out: it is their
 * own data. The platform's owner may take it before deleting a shop.
 */
class ShopDataController extends Controller
{
    public function own(Request $request, string $shop): StreamedResponse
    {
        $workspace = WorkspaceAccess::selected($request);
        abort_unless($workspace !== null && $workspace->slug === $shop
            && WorkspaceAccess::ownedShops($request->user())->where('tenants.id', $workspace->tenant_id)->exists(), 404);

        return $this->download($request, (int) $workspace->tenant_id, $shop);
    }

    public function platform(Request $request, string $shop): StreamedResponse
    {
        $tenantId = DB::table('tenants')->where('slug', $shop)->value('id');
        abort_if($tenantId === null, 404);

        return $this->download($request, (int) $tenantId, $shop);
    }

    private function download(Request $request, int $tenantId, string $shop): StreamedResponse
    {
        // One transaction, so that the sheets agree with each other.
        $bytes = DB::transaction(fn (): string => ShopDataExport::workbook($tenantId));
        AuditLog::append('shop.data_exported', 'tenant', $tenantId, $tenantId, (int) $request->user()->getKey(), []);

        return response()->streamDownload(function () use ($bytes): void {
            echo $bytes;
        }, $shop.'-data-'.Cashbook::today().'.xlsx', ['Content-Type' => Xlsx::MIME]);
    }
}
