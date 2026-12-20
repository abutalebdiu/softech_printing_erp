<?php

namespace App\Http\Middleware;

use Illuminate\Http\Request;
use Illuminate\Session\Middleware\StartSession;

class StartWebSession extends StartSession
{
    protected function storeCurrentUrl(Request $request, mixed $session): void
    {
        if (! $request->routeIs('transfer.public.*')) {
            parent::storeCurrentUrl($request, $session);
        }
    }
}
