<?php

namespace App\Http\Controllers;

use App\SubscriptionAccess;
use App\TenantRoles;
use App\WorkspaceAccess;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class DocumentScannerController extends Controller
{
    public function freeTool(): Response
    {
        return Inertia::render('DocumentScanner', ['shop' => null, 'ocrBase' => asset('ocr')]);
    }

    public function studio(Request $request): Response
    {
        $workspace = WorkspaceAccess::selected($request);
        abort_if($workspace === null, 404);
        abort_unless(
            TenantRoles::canUseDocumentTools($request->user(), $workspace->tenant_id)
            && SubscriptionAccess::hasModule(SubscriptionAccess::effective($workspace->tenant_id), 'M05'),
            403,
        );

        return Inertia::render('DocumentScanner', [
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en],
            'ocrBase' => asset('ocr'),
        ]);
    }
}
