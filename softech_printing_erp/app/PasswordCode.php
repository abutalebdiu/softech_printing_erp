<?php

namespace App;

use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;

/** The six digit code that replaces a forgotten password, texted to the account's mobile number. */
final class PasswordCode
{
    /** Where the code for a number is kept, hashed, for ten minutes. */
    public static function key(string $phone): string
    {
        return 'sms-reset:'.hash('sha256', $phone);
    }

    /**
     * Makes a new code, which replaces any earlier one, and texts it to the account's number.
     *
     * @return int the gateway's response code, as {@see BulkSms::send()} gives it
     */
    public static function send(User $user): int
    {
        $phone = (string) $user->phone;
        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        Cache::put(self::key($phone), ['user' => $user->getKey(), 'hash' => Hash::make($code)], now()->addMinutes(10));
        RateLimiter::clear('sms-code-try:'.$phone);

        return BulkSms::send($phone, __('messaging.code_sms', ['code' => $code]), 'password_code', (int) $user->getKey());
    }
}
