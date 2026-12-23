<?php

namespace App\Http\Middleware;

use App\PrintCostAccess;
use App\PrintRateCards;
use App\SubscriptionAccess;
use App\WorkspaceAccess;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsurePrintCostAccess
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
            SubscriptionAccess::hasModule(SubscriptionAccess::effective($workspace->tenant_id), 'M23')
            && PrintCostAccess::canQuote($request->user(), $workspace->tenant_id),
            403,
        );
        $request->attributes->set('printCostWorkspace', $workspace);
        $request->attributes->set('printCostRates', PrintRateCards::current($workspace->tenant_id));

        $response = $next($request);
        $response->headers->add(['Cache-Control' => 'private, no-store', 'Referrer-Policy' => 'no-referrer']);

        return $response;
    }
}
