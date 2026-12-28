<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

class EncryptHistory
{
    /**
     * Encrypts the browser history of a page wherever the browser can do it.
     *
     * A browser has no Web Crypto on a plain-http address other than this computer's own, and Inertia then fails to
     * change the page at all. That is met only when the app is opened by its network address during local work, for
     * example to try it from a phone, so encryption is left off there. Everywhere else, production included, it
     * stays on.
     */
    public function handle(Request $request, Closure $next): Response
    {
        Inertia::encryptHistory(! $this->browserCannotEncrypt($request));

        return $next($request);
    }

    private function browserCannotEncrypt(Request $request): bool
    {
        return app()->isLocal() && ! $request->isSecure()
            && ! in_array($request->getHost(), ['localhost', '127.0.0.1', '[::1]'], true);
    }
}
