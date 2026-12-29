<?php

namespace App\Http\Controllers;

use App\BdLocations;
use App\Models\User;
use App\WorkspaceAccess;
use Closure;
use Illuminate\Auth\Events\Registered;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Auth\EmailVerificationRequest;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\Response as HttpResponse;

class AccountController extends Controller
{
    public function loginForm(): Response
    {
        return Inertia::render('Account', ['mode' => 'login']);
    }

    public function registrationForm(): Response
    {
        return Inertia::render('Account', ['mode' => 'register', 'locations' => BdLocations::all()]);
    }

    public function login(Request $request): RedirectResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'string', 'email:rfc', 'max:255'],
            'password' => ['bail', 'required', 'string', $this->validatePasswordBytes(...)],
        ]);

        $authenticated = Auth::guard('web')->attemptWhen([
            'email' => [$credentials['email'], Str::lower($credentials['email'])],
            'password' => $credentials['password'],
        ], fn (User $user): bool => $user->canSignIn());

        if (! $authenticated) {
            throw ValidationException::withMessages(['email' => __('These credentials do not match our records.')]);
        }

        $request->session()->regenerate();
        // With one branch there is nothing to choose, so the page that was asked for before signing in can open.
        $branches = WorkspaceAccess::branches($request->user())->limit(2)->pluck('branches.id');
        if ($branches->count() === 1) {
            $request->session()->put('workspace_branch', (int) $branches->first());
        }

        return redirect()->intended(route('dashboard'));
    }

    public function register(Request $request): RedirectResponse
    {
        $attributes = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'string', 'email:rfc', 'max:191'],
            'password' => ['bail', 'required', 'string', 'min:12', 'confirmed', $this->validatePasswordBytes(...)],
            'district_id' => ['bail', 'required', 'integer', Rule::in(BdLocations::districtIds())],
            'upazila_id' => ['bail', 'required', 'integer', Rule::in(BdLocations::areaIds($request->integer('district_id')))],
            'address' => ['required', 'string', 'max:500'],
        ]);
        $attributes['email'] = Str::lower($attributes['email']);

        if (User::query()->whereRaw('LOWER(email) = ?', [$attributes['email']])->exists()) {
            throw ValidationException::withMessages(['email' => __('This email address is already registered.')]);
        }

        $user = new User($attributes);
        $user->locale = app()->getLocale();

        try {
            $user->save();
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['email' => __('This email address is already registered.')]);
        }

        Auth::guard('web')->login($user);
        $request->session()->regenerate();
        event(new Registered($user));

        return to_route('verification.notice');
    }

    public function verificationNotice(Request $request): Response|RedirectResponse
    {
        abort_unless($request->user()->canSignIn(), 403);

        return $request->user()->hasVerifiedEmail()
            ? to_route('dashboard')
            : Inertia::render('Account', [
                'mode' => 'verify', 'verifyEmail' => $request->user()->email, 'changeEmailUrl' => route('verification.email'),
            ]);
    }

    /**
     * Puts right an address that was typed wrongly at registration, before it has been verified. The password is asked
     * again, so that someone at an open computer cannot move the account to their own address. Links sent to the old
     * address stop working, because each one is signed for the address it went to.
     */
    public function changeEmail(Request $request): RedirectResponse
    {
        $user = $request->user();
        abort_unless($user->canSignIn(), 403);
        if ($user->hasVerifiedEmail()) {
            return to_route('dashboard');
        }

        $attributes = $request->validate([
            'email' => ['required', 'string', 'email:rfc', 'max:191'],
            'password' => ['bail', 'required', 'string', $this->validatePasswordBytes(...), 'current_password:web'],
        ]);
        $email = Str::lower($attributes['email']);
        $taken = ValidationException::withMessages(['email' => __('This email address is already registered.')]);

        if (User::query()->whereRaw('LOWER(email) = ?', [$email])->whereKeyNot($user->getKey())->exists()) {
            throw $taken;
        }
        try {
            $user->forceFill(['email' => $email])->save();
        } catch (UniqueConstraintViolationException) {
            throw $taken;
        }
        $user->sendEmailVerificationNotification();

        return to_route('verification.notice')->with('status', 'verification-sent');
    }

    public function verify(EmailVerificationRequest $request): RedirectResponse
    {
        abort_unless($request->user()->canSignIn(), 403);
        $request->fulfill();

        return to_route('dashboard');
    }

    public function resendVerification(Request $request): RedirectResponse
    {
        $user = $request->user();
        abort_unless($user->canSignIn(), 403);

        if ($user->hasVerifiedEmail()) {
            return to_route('dashboard');
        }

        $user->sendEmailVerificationNotification();

        return to_route('verification.notice')->with('status', 'verification-sent');
    }

    public function language(Request $request): RedirectResponse
    {
        $locale = $request->validate(['locale' => ['required', 'in:bn,en']])['locale'];
        $request->user()?->forceFill(['locale' => $locale])->save();
        Cookie::queue('app_locale', $locale, 525600);

        $target = $request->input('return_to');
        if (is_string($target) && str_starts_with($target, '/') && ! str_starts_with($target, '//')
            && ! str_contains($target, '\\') && preg_match('/[\x00-\x20\x7f]/', $target) === 0) {
            return redirect()->to($request->getSchemeAndHttpHost().$target);
        }

        return back();
    }

    public function logout(Request $request): HttpResponse
    {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return Inertia::location(route('home'));
    }

    private function validatePasswordBytes(string $attribute, string $value, Closure $fail): void
    {
        if (strlen($value) > 72 || str_contains($value, "\0")) {
            $fail(__('Enter a password of 72 bytes or fewer, without null characters.'));
        }
    }
}
