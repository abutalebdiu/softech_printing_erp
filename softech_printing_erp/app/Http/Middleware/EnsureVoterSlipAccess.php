<?php

namespace App\Http\Middleware;

use App\VoterRecords;
use App\VoterSlips;
use App\WorkspaceAccess;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * The voter slip pages exist only for a shop that has an authorization on record, and only an owner or a manager
 * may open them. Whether the shop may load or print right now is checked again by each request that needs it.
 * Lists whose days are over are deleted on the way in, so none is shown after its time even without the daily task.
 */
class EnsureVoterSlipAccess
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
            VoterSlips::canUse($request->user(), $workspace->tenant_id) && VoterSlips::authorization($workspace->tenant_id) !== null,
            403,
        );
        $request->attributes->set('voterSlipWorkspace', $workspace);
        VoterRecords::prune($workspace->tenant_id);

        $response = $next($request);
        $response->headers->add(['Cache-Control' => 'private, no-store', 'Referrer-Policy' => 'no-referrer']);

        return $response;
    }
}
