<?php

namespace App\Http\Controllers;

use App\SubscriptionAccess;
use App\TenantRoles;
use App\WorkspaceAccess;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * FR-07-01 to 07-10 (and the public CV maker, FR-36-09). The document is written and kept in the browser; the server only
 * serves the page. Nothing a person types, no photo and no saved version is sent here.
 */
class CvBuilderController extends Controller
{
    public function freeTool(): Response
    {
        return Inertia::render('CvBuilder', ['shop' => null]);
    }

    public function studio(Request $request): Response
    {
        $workspace = WorkspaceAccess::selected($request);
        abort_if($workspace === null, 404);
        abort_unless(
            TenantRoles::canUseDocumentTools($request->user(), $workspace->tenant_id)
            && SubscriptionAccess::hasModule(SubscriptionAccess::effective($workspace->tenant_id), 'M07'),
            403,
        );

        return Inertia::render('CvBuilder', [
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en],
        ]);
    }
}
