<?php

namespace App\Http\Controllers;

use App\BdLocations;
use App\BulkSms;
use App\Models\User;
use App\PlatformOptions;
use App\ShopApplication;
use App\ShopLifecycle;
use App\WorkspaceAccess;
use Closure;
use Illuminate\Auth\Events\Registered;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Auth\EmailVerificationRequest;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Facades\DB;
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

    public function registrationForm(Request $request): Response
    {
        return Inertia::render('Account', [
            'mode' => 'register', 'locations' => BdLocations::all(),
            'businessTypes' => ShopApplication::BUSINESS_TYPES,
            ...ShopApplication::formProps(),
            // A package chosen on the pricing page is already chosen here.
            'plan' => is_string($request->query('plan')) ? $request->query('plan') : null,
        ]);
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

    /**
     * Creates an account together with its shop, package and payment. Staff do not sign up here: a shop adds them from
     * its staff page (App\StaffManagement).
     */
    public function register(Request $request): RedirectResponse
    {
        $request->merge(ShopApplication::normalize($request->all()));
        if (is_string($request->input('phone'))) {
            $request->merge(['phone' => BulkSms::mobile($request->input('phone')) ?? $request->input('phone')]);
        }

        $attributes = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'string', 'email:rfc', 'max:191'],
            'password' => ['bail', 'required', 'string', 'min:6', 'confirmed', $this->validatePasswordBytes(...)],
            // Where a forgotten password can be sent by SMS.
            'phone' => ['bail', 'required', 'string', 'regex:/\A01[3-9][0-9]{8}\z/', Rule::unique('users', 'phone')],
            'district_id' => ['bail', 'required', 'integer', Rule::in(BdLocations::districtIds())],
            'upazila_id' => ['bail', 'required', 'integer', Rule::in(BdLocations::areaIds($request->integer('district_id')))],
            'address' => ['required', 'string', 'max:500'],
            ...ShopApplication::rules($request->all(), planRequired: true),
        ], [...ShopApplication::messages(), 'phone.regex' => __('messaging.phone_invalid'), 'phone.unique' => __('messaging.phone_taken')],
            [...ShopApplication::attributes(), 'phone' => __('messaging.fields.phone')]);
        $attributes['email'] = Str::lower($attributes['email']);
        $taken = ValidationException::withMessages(['email' => __('This email address is already registered.')]);

        if (User::query()->whereRaw('LOWER(email) = ?', [$attributes['email']])->exists()) {
            throw $taken;
        }
        ShopApplication::checkAmount($attributes);

        $user = new User(Arr::only($attributes, ['name', 'email', 'password', 'phone', 'district_id', 'upazila_id', 'address']));
        $user->locale = app()->getLocale();
        $user->awaiting_approval = PlatformOptions::requiresUserApproval();

        try {
            // The account and the shop are saved together, so that a refused shop does not leave a lone account behind.
            DB::transaction(function () use ($user, $attributes): void {
                $user->save();
                ShopApplication::open($user, $attributes);
            });
        } catch (UniqueConstraintViolationException $exception) {
            if (User::query()->whereRaw('LOWER(email) = ?', [$attributes['email']])->exists()) {
                throw $taken;
            }
            if (User::query()->where('phone', $attributes['phone'])->exists()) {
                throw ValidationException::withMessages(['phone' => __('messaging.phone_taken')]);
            }
            if (DB::table('tenants')->where('slug', $attributes['slug'])->exists()) {
                throw ValidationException::withMessages(['slug' => __('This shop link is already in use.')]);
            }

            throw $exception;
        }

        Auth::guard('web')->login($user);
        $request->session()->regenerate();
        $this->passWhenVerificationIsOff($user);
        // A mail server that is down must not turn a saved registration into an error: the next page can send it again.
        // No mail goes out for an address that already counts as verified.
        rescue(fn () => event(new Registered($user)));

        return to_route($user->hasVerifiedEmail() ? 'dashboard' : 'verification.notice');
    }

    public function verificationNotice(Request $request): Response|RedirectResponse
    {
        abort_unless($request->user()->canSignIn(), 403);
        // Someone left waiting from when verification was on gets in on their next visit.
        $this->passWhenVerificationIsOff($request->user());

        return $request->user()->hasVerifiedEmail()
            ? to_route('dashboard')
            : Inertia::render('Account', [
                'mode' => 'verify', 'verifyEmail' => $request->user()->email, 'changeEmailUrl' => route('verification.email'),
            ]);
    }

    /** Where a new account waits while the platform owner has not let it in. */
    public function approvalNotice(Request $request): Response|RedirectResponse
    {
        $user = $request->user();
        abort_unless($user->canSignIn(), 403);
        if (! $user->hasVerifiedEmail()) {
            return to_route('verification.notice');
        }
        if (! $user->isAwaitingApproval()) {
            // Approval may just have been switched off, with a trial shop that waited for it.
            ShopLifecycle::openWaitingTrials($user);

            return to_route('dashboard');
        }

        return Inertia::render('Account', ['mode' => 'waiting']);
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
        ShopLifecycle::openWaitingTrials($request->user());

        return to_route('dashboard');
    }

    public function resendVerification(Request $request): RedirectResponse
    {
        $user = $request->user();
        abort_unless($user->canSignIn(), 403);
        $this->passWhenVerificationIsOff($user);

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

    /** With verification switched off (admin/settings), a waiting account takes its address as it was typed. */
    private function passWhenVerificationIsOff(User $user): void
    {
        if (! PlatformOptions::requiresEmailVerification() && $user->markEmailAsVerified()) {
            ShopLifecycle::openWaitingTrials($user);
        }
    }

    private function validatePasswordBytes(string $attribute, string $value, Closure $fail): void
    {
        if (strlen($value) > 72 || str_contains($value, "\0")) {
            $fail(__('Enter a password of 72 bytes or fewer, without null characters.'));
        }
    }
}
