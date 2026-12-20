<?php

namespace App\Http\Controllers;

use App\Http\Middleware\EnsurePlatformSecondFactor;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use PragmaRX\Google2FA\Google2FA;

class PlatformTwoFactorController extends Controller
{
    public function show(Request $request): Response|RedirectResponse
    {
        $user = $request->user();
        abort_unless($user->canAccessPlatform(), 403);

        if (EnsurePlatformSecondFactor::confirmedFor($user, $request->session())) {
            return to_route($user->platformHomeRoute());
        }

        return Inertia::render('PlatformVerification', ['hasAuthenticator' => $user->two_factor_secret !== null]);
    }

    public function confirm(Request $request, Google2FA $authenticator): RedirectResponse
    {
        abort_unless($request->user()?->canAccessPlatform(), 403);
        $code = $request->validate(['authenticator_code' => ['required', 'string', 'digits:6']])['authenticator_code'];
        $userId = $request->user()->getKey();

        $user = DB::transaction(function () use ($authenticator, $code, $userId): User {
            $user = User::query()->lockForUpdate()->findOrFail($userId);
            abort_unless($user->canAccessPlatform(), 403);

            $step = $user->two_factor_secret === null ? false : $authenticator->verifyKeyNewer(
                $user->two_factor_secret, $code, $user->two_factor_last_used_step ?? 0, 1,
            );

            if (! is_int($step)) {
                throw ValidationException::withMessages(['authenticator_code' => __('The authenticator code is invalid or has already been used.')]);
            }

            $user->forceFill([
                'two_factor_confirmed_at' => $user->two_factor_confirmed_at ?? now(),
                'two_factor_last_used_step' => $step,
            ])->save();

            return $user;
        }, 3);

        EnsurePlatformSecondFactor::confirm($user, $request->session());

        return to_route($user->platformHomeRoute());
    }
}
