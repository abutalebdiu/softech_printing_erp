<?php

namespace App\Http\Controllers;

use App\AuditLog;
use App\BulkSms;
use Closure;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/** A signed-in person changes their own password, or the mobile number a forgotten one is sent to. */
class AccountPasswordController extends Controller
{
    public function edit(Request $request): Response
    {
        return Inertia::render('AccountPassword', [
            'saveUrl' => route('account.password.update'), 'backUrl' => route('dashboard'),
            'phone' => $request->user()->phone ?? '', 'phoneUrl' => route('account.phone.update'),
        ]);
    }

    public function updatePhone(Request $request): RedirectResponse
    {
        $user = $request->user();
        if (is_string($request->input('phone'))) {
            $request->merge(['phone' => BulkSms::mobile($request->input('phone')) ?? $request->input('phone')]);
        }
        $data = $request->validate([
            'phone' => ['bail', 'required', 'string', 'regex:/\A01[3-9][0-9]{8}\z/', Rule::unique('users', 'phone')->ignore($user->getKey())],
            // Asked again, so that someone at an open computer cannot point the account's recovery at their own phone.
            'current_password' => ['bail', 'required', 'string', 'current_password:web'],
        ], ['phone.regex' => __('messaging.phone_invalid'), 'phone.unique' => __('messaging.phone_taken')], __('messaging.fields'));

        $user->forceFill(['phone' => $data['phone'], 'phone_verified_at' => null])->save();
        AuditLog::append('account.phone_changed', 'user', $user->getKey(), null, $user->getKey(), []);

        return to_route('account.password.edit')->with('status', 'phone-saved');
    }

    public function update(Request $request): RedirectResponse
    {
        $password = $request->validate([
            'current_password' => ['bail', 'required', 'string', 'current_password:web'],
            'password' => ['bail', 'required', 'string', 'min:6', 'confirmed', 'different:current_password', $this->validatePasswordBytes(...)],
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
