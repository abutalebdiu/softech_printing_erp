<?php

namespace App\Http\Middleware;

use App\PrintAgents;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** A connected PC is known by the token it was given when it was connected; there is no session and no user. */
class AuthenticatePrintAgent
{
    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $token = $request->bearerToken();
        $agent = is_string($token) && strlen($token) === 48 ? PrintAgents::byToken($token) : null;
        if ($agent === null) {
            return response()->json(['message' => 'token'], 401);
        }
        $request->attributes->set('print_agent', $agent);

        return $next($request);
    }
}
