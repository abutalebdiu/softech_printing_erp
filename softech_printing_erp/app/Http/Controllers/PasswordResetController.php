<?php

namespace App\Http\Controllers;

use App\BulkSms;
use App\Messaging;
use App\Models\User;
use App\Money;
use App\ShopLifecycle;
use Closure;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\Response as HttpResponse;

/**
 * Forgotten password. Either a link goes to the email address on the account, or, once the platform owner has set up
 * the SMS gateway, a six digit code goes to its mobile number. The pages that ask answer the same way for every address
 * and number, so they cannot be used to find out who has an account.
 */
class PasswordResetController extends Controller
{
    public function requestForm(): Response
    {
        return Inertia::render('Account', ['mode' => 'forgot', 'sms' => Messaging::smsReady(), 'smsUrl' => route('password.sms')]);
    }

    public function sendCode(Request $request): RedirectResponse
    {
        abort_unless(Messaging::smsReady(), 404);
        $phone = BulkSms::mobile($request->validate(['phone' => ['required', 'string', 'max:20']], [], __('messaging.fields'))['phone']);
        if ($phone === null) {
            throw ValidationException::withMessages(['phone' => __('messaging.phone_invalid')]);
        }
        // Each SMS costs money and reaches a real person: one a minute and five an hour to a number, with an account or not.
        if (RateLimiter::hit('sms-code-minute:'.$phone, 60) > 1 || RateLimiter::hit('sms-code-hour:'.$phone, 3600) > 5) {
            throw ValidationException::withMessages(['phone' => __('messaging.code_wait')]);
        }

        // After the reply is sent, so a number with an account does not answer more slowly than one without.
        defer(function () use ($phone): void {
            $user = User::query()->where('phone', $phone)->first();
            if ($user?->canSignIn()) {
                $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
                Cache::put(self::codeKey($phone), ['user' => $user->getKey(), 'hash' => Hash::make($code)], now()->addMinutes(10));
                RateLimiter::clear('sms-code-try:'.$phone);
                BulkSms::send($phone, __('messaging.code_sms', ['code' => $code]));
            }
        });
        $request->session()->put('sms_reset_phone', $phone);

        return to_route('password.code')->with('status', 'code-sent');
    }

    public function codeForm(Request $request): HttpResponse
    {
        $phone = $request->session()->get('sms_reset_phone');
        if (! is_string($phone)) {
            return to_route('password.request');
        }

        return Inertia::render('Account', ['mode' => 'code', 'phone' => $phone, 'smsUrl' => route('password.sms'), 'codeUrl' => route('password.code.reset')])
            ->toResponse($request)->header('Cache-Control', 'private, no-store');
    }

    public function resetByCode(Request $request): RedirectResponse
    {
        $phone = $request->session()->get('sms_reset_phone');
        if (! is_string($phone)) {
            return to_route('password.request');
        }
        if (is_string($request->input('code'))) {
            $request->merge(['code' => Money::normalizeInput($request->input('code'))]);
        }
        $input = $request->validate([
            'code' => ['required', 'string', 'max:12'],
            'password' => ['bail', 'required', 'string', 'min:6', 'confirmed', $this->validatePasswordBytes(...)],
        ], [], __('messaging.fields'));

        $saved = Cache::get(self::codeKey($phone));
        // Counted before it is checked: five tries for a code, however fast they come.
        $allowed = RateLimiter::hit('sms-code-try:'.$phone, 600) <= 5;
        $user = $allowed && $saved !== null && Hash::check($input['code'], $saved['hash']) ? User::query()->find($saved['user']) : null;
        if ($user === null || ! $user->canSignIn() || $user->phone !== $phone) {
            throw ValidationException::withMessages(['code' => __('messaging.code_wrong')]);
        }

        Cache::forget(self::codeKey($phone));
        $this->setPassword($user, $input['password']);
        Password::broker()->deleteToken($user);
        $request->session()->forget('sms_reset_phone');

        return to_route('login')->with('status', 'password-reset');
    }

    public function sendLink(Request $request): RedirectResponse
    {
        $email = $request->validate(['email' => ['required', 'string', 'email:rfc', 'max:255']])['email'];

        // After the reply is sent, so an address with an account does not answer more slowly than one without.
        defer(function () use ($email): void {
            $user = User::query()->whereRaw('LOWER(email) = ?', [Str::lower($email)])->first();
            if ($user?->canSignIn()) {
                Password::sendResetLink(['email' => $user->email]);
            }
        });

        return to_route('password.request')->with('status', 'reset-link-sent');
    }

    public function resetForm(Request $request, string $token): HttpResponse
    {
        $email = $request->query('email');

        return Inertia::render('Account', ['mode' => 'reset', 'token' => $token, 'email' => is_string($email) ? $email : ''])
            ->toResponse($request)
            ->header('Cache-Control', 'private, no-store')->header('Referrer-Policy', 'no-referrer');
    }

    public function reset(Request $request): RedirectResponse
    {
        $input = $request->validate([
            'token' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email:rfc', 'max:255'],
            'password' => ['bail', 'required', 'string', 'min:6', 'confirmed', $this->validatePasswordBytes(...)],
        ]);
        $user = User::query()->whereRaw('LOWER(email) = ?', [Str::lower($input['email'])])->first();

        $status = $user === null || ! $user->canSignIn() ? Password::INVALID_USER : Password::reset(
            ['email' => $user->email, 'token' => $input['token'], 'password' => $input['password'], 'password_confirmation' => $input['password']],
            function (User $user, string $password): void {
                // The link reached this address, so the address is verified: this is how invited staff get in.
                if (! $user->hasVerifiedEmail()) {
                    $user->markEmailAsVerified();
                    ShopLifecycle::openWaitingTrials($user);
                }
                $this->setPassword($user, $password);
            },
        );

        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages(['email' => __('password_reset.invalid_link')]);
        }

        return to_route('login')->with('status', 'password-reset');
    }

    private function setPassword(User $user, string $password): void
    {
        $user->forceFill(['password' => $password, 'remember_token' => Str::random(60)])->save();
        // Anyone who was signed in with the old password is signed out.
        if (config('session.driver') === 'database') {
            DB::table((string) config('session.table', 'sessions'))->where('user_id', $user->getKey())->delete();
        }
        event(new PasswordReset($user));
    }

    private static function codeKey(string $phone): string
    {
        return 'sms-reset:'.hash('sha256', $phone);
    }

    private function validatePasswordBytes(string $attribute, string $value, Closure $fail): void
    {
        if (strlen($value) > 72 || str_contains($value, "\0")) {
            $fail(__('Enter a password of 72 bytes or fewer, without null characters.'));
        }
    }
}
