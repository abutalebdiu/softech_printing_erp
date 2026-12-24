<?php

namespace App\Http\Middleware;

use App\PublicSite;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Gives a free tool page its title, description, canonical address and a text fallback in the first HTML. */
class PublicToolPage
{
    public function handle(Request $request, Closure $next): Response
    {
        $tool = PublicSite::toolForRoute($request->route()?->getName());
        if ($tool !== null) {
            view()->share('meta', PublicSite::toolMeta($tool));
        }

        return $next($request);
    }
}
