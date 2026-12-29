<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Contracts\Session\Session;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsurePlatformSecondFactor
{
    private const SESSION_KEY = 'platform_shop_review';

    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        if (! self::confirmedFor($request->user(), $request->session())) {
            return to_route('admin.two-factor.show');
        }

        return $next($request);
    }

    public static function confirm(User $user, Session $session): void
    {
        $session->regenerate(true);
        $session->put(self::SESSION_KEY, [
            'user_id' => $user->getKey(),
            'credential' => $user->platformReviewCredential(),
            'expires_at' => now()->addMinutes(15)->timestamp,
        ]);
    }

    /** Where the second factor is switched off, having platform access is enough. */
    public static function confirmedFor(User $user, Session $session): bool
    {
        if (! config('security.platform_two_factor')) {
            return $user->canAccessPlatform();
        }

        $confirmation = $session->get(self::SESSION_KEY);
        $credential = $user->platformReviewCredential();

        return $user->canAccessPlatform()
            && $credential !== null
            && ($confirmation['user_id'] ?? null) === $user->getKey()
            && ($confirmation['expires_at'] ?? 0) > now()->timestamp
            && is_string($confirmation['credential'] ?? null)
            && hash_equals($credential, $confirmation['credential']);
    }
}
