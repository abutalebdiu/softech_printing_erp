<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Keeps a new account at the waiting page until the platform owner lets it in, when they ask for that. */
class EnsureAccountIsApproved
{
    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->user()?->isAwaitingApproval()) {
            return redirect()->route('approval.notice');
        }

        return $next($request);
    }
}
