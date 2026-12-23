<?php

namespace App\Http\Controllers;

use App\SubscriptionAccess;
use App\TenantRoles;
use App\WorkspaceAccess;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** FR-20-10, 20-11 and 20-13. The tools run in the browser; the server only serves the page. */
class BanglaToolsController extends Controller
{
    public function freeTool(): Response
    {
        return Inertia::render('BanglaTools', ['shop' => null]);
    }

    public function studio(Request $request): Response
    {
        $workspace = WorkspaceAccess::selected($request);
        abort_if($workspace === null, 404);
        abort_unless(
            TenantRoles::canUseDocumentTools($request->user(), $workspace->tenant_id)
            && SubscriptionAccess::hasModule(SubscriptionAccess::effective($workspace->tenant_id), 'M20'),
            403,
        );

        return Inertia::render('BanglaTools', [
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en],
        ]);
    }
}
