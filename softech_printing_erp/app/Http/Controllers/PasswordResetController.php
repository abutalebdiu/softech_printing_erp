<?php

namespace App\Http\Controllers;

use App\Models\User;
use Closure;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\Response as HttpResponse;

/**
 * Forgotten password. A link goes to the email address on the account; opening it lets the person choose a new
 * password. The page that asks for the link answers the same way for every address, so it cannot be used to find
 * out who has an account.
 */
class PasswordResetController extends Controller
{
    public function requestForm(): Response
    {
        return Inertia::render('Account', ['mode' => 'forgot']);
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
            'password' => ['bail', 'required', 'string', 'min:12', 'confirmed', $this->validatePasswordBytes(...)],
        ]);
        $user = User::query()->whereRaw('LOWER(email) = ?', [Str::lower($input['email'])])->first();

        $status = $user === null || ! $user->canSignIn() ? Password::INVALID_USER : Password::reset(
            ['email' => $user->email, 'token' => $input['token'], 'password' => $input['password'], 'password_confirmation' => $input['password']],
            function (User $user, string $password): void {
                $user->forceFill(['password' => $password, 'remember_token' => Str::random(60)])->save();
                // Anyone who was signed in with the old password is signed out.
                if (config('session.driver') === 'database') {
                    DB::table((string) config('session.table', 'sessions'))->where('user_id', $user->getKey())->delete();
                }
                event(new PasswordReset($user));
            },
        );

        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages(['email' => __('password_reset.invalid_link')]);
        }

        return to_route('login')->with('status', 'password-reset');
    }

    private function validatePasswordBytes(string $attribute, string $value, Closure $fail): void
    {
        if (strlen($value) > 72 || str_contains($value, "\0")) {
            $fail(__('Enter a password of 72 bytes or fewer, without null characters.'));
        }
    }
}
