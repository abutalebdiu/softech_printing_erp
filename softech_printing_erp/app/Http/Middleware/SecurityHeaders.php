<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Adds the headers that tell the browser what a page may do: not be framed by another site, not have its file types
 * guessed, send little in the Referer header, use the camera only on this site, and load scripts only from this site.
 * A header a controller has already set (the password reset page sets its own Referrer-Policy) is left alone.
 */
class SecurityHeaders
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        // PHP adds its own version to every answer unless the server's settings say not to.
        if (! headers_sent()) {
            header_remove('X-Powered-By');
        }
        $headers = [
            'X-Content-Type-Options' => 'nosniff',
            'X-Frame-Options' => 'SAMEORIGIN',
            'Referrer-Policy' => 'strict-origin-when-cross-origin',
            'Permissions-Policy' => 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
        ];

        $maxAge = (int) config('security.hsts_max_age');
        if ($request->isSecure() && $maxAge > 0) {
            $headers['Strict-Transport-Security'] = 'max-age='.$maxAge;
        }

        $mode = config('security.csp');
        if (in_array($mode, ['enforce', 'report-only'], true) && ! file_exists(public_path('hot'))) {
            $headers[$mode === 'enforce' ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only'] = self::policy($request->isSecure());
        }

        foreach ($headers as $name => $value) {
            if (! $response->headers->has($name)) {
                $response->headers->set($name, $value);
            }
        }

        return $response;
    }

    /**
     * Scripts come only from this site (the tools run in the browser from the built files, with a worker for PDF reading
     * and WebAssembly decoders for some PDF images). Styles may be inline because the pages set a few style attributes.
     * Photos are made in the browser, so images may be `blob:` and `data:`. Nothing may embed a plug-in, change the
     * base address, send a form to another site, or be framed by another site.
     */
    public static function policy(bool $secure = false): string
    {
        $directives = [
            "default-src 'self'",
            "script-src 'self' 'wasm-unsafe-eval'",
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob:",
            "font-src 'self' data:",
            "connect-src 'self' blob: data:",
            "worker-src 'self' blob:",
            "frame-src 'self' blob:",
            "media-src 'self' blob:",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'",
            "frame-ancestors 'self'",
        ];
        if ($secure) {
            $directives[] = 'upgrade-insecure-requests';
        }

        return implode('; ', $directives);
    }
}
