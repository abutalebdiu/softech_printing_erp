<?php

namespace App\Http\Middleware;

use App\SubscriptionAccess;
use App\TenantRoles;
use App\WorkspaceAccess;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureCustomerAccess
{
    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $workspace = WorkspaceAccess::selected($request);
        abort_if($workspace === null, 404);
        abort_unless(
            TenantRoles::canUseDocumentTools($request->user(), $workspace->tenant_id)
            && SubscriptionAccess::hasModule(SubscriptionAccess::effective($workspace->tenant_id), 'M12'),
            403,
        );
        $request->attributes->set('customerWorkspace', $workspace);

        $response = $next($request);
        if ($response->isRedirection() && $request->session()->has('errors')) {
            $request->session()->forget('_old_input');
        }
        $response->headers->add(['Cache-Control' => 'private, no-store', 'Referrer-Policy' => 'no-referrer']);

        return $response;
    }
}
