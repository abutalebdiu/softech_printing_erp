<?php

namespace App\Http\Middleware;

use Illuminate\Http\Request;
use Illuminate\Session\Middleware\StartSession;

class StartWebSession extends StartSession
{
    protected function storeCurrentUrl(Request $request, mixed $session): void
    {
        // Addresses that carry a private link's secret are not kept in the session.
        if (! $request->routeIs('transfer.public.*', 'track.*')) {
            parent::storeCurrentUrl($request, $session);
        }
    }
}
