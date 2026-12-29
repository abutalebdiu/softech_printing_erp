<?php

namespace App\Http\Controllers;

use App\AuditLog;
use Closure;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;

/** A signed-in person changes their own password. The one in use has to be given first. */
class AccountPasswordController extends Controller
{
    public function edit(): Response
    {
        return Inertia::render('AccountPassword', ['saveUrl' => route('account.password.update'), 'backUrl' => route('dashboard')]);
    }

    public function update(Request $request): RedirectResponse
    {
        $password = $request->validate([
            'current_password' => ['bail', 'required', 'string', 'current_password:web'],
            'password' => ['bail', 'required', 'string', 'min:12', 'confirmed', 'different:current_password', $this->validatePasswordBytes(...)],
        ])['password'];
        $user = $request->user();

        $user->forceFill(['password' => $password, 'remember_token' => Str::random(60)])->save();
        $request->session()->regenerate(true);
        // Anyone else who is signed in to this account, or holds an old reset link, is shut out.
        if (config('session.driver') === 'database') {
            DB::table((string) config('session.table', 'sessions'))->where('user_id', $user->getKey())
                ->where('id', '!=', $request->session()->getId())->delete();
        }
        Password::broker()->deleteToken($user);
        AuditLog::append('account.password_changed', 'user', $user->getKey(), null, $user->getKey(), []);

        return to_route('account.password.edit')->with('status', 'password-changed');
    }

    private function validatePasswordBytes(string $attribute, string $value, Closure $fail): void
    {
        if (strlen($value) > 72 || str_contains($value, "\0")) {
            $fail(__('Enter a password of 72 bytes or fewer, without null characters.'));
        }
    }
}
