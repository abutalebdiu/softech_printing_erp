<?php

namespace App\Http\Middleware;

use App\WorkspaceAccess;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * A shop page opened straight after signing in, from a bookmark or a link, has no branch in the session yet. Someone
 * with one branch gets it when they sign in. Someone with several chooses on the workspace and is then taken back to
 * the page.
 */
class EnsureBranchChosen
{
    public const RETURN_TO = 'workspace_return_to';

    /**
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        // The workspace chooses for itself; the account, registration and support pages also work without a branch.
        // A branch that is already in the session is left alone, whatever it is: the page decides if it may be used.
        if (! $request->isMethod('GET') || $request->routeIs('dashboard', 'account.*', 'shops.*', 'support.*') || $request->session()->has('workspace_branch')) {
            return $next($request);
        }

        if ($request->expectsJson() || WorkspaceAccess::branches($request->user())->limit(2)->pluck('branches.id')->count() < 2) {
            return $next($request);
        }
        $request->session()->put(self::RETURN_TO, $request->getRequestUri());

        return to_route('dashboard');
    }
}
