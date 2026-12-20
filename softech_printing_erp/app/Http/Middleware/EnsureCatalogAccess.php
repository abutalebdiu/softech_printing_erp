<?php

namespace App\Http\Middleware;

use App\CatalogAccess;
use App\CatalogEntity;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureCatalogAccess
{
    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next, string $entity): Response
    {
        $request->attributes->set('catalogWorkspace', CatalogAccess::authorize($request));
        $request->attributes->set('catalogEntity', CatalogEntity::from($entity));

        return $next($request);
    }
}
