<?php

namespace App;

use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

/**
 * How the platform sends mail and SMS, as the platform owner set it on screen (admin/messaging). Kept in
 * `platform_settings`; the mail password and the SMS API key are encrypted with the application key. While mail is not
 * switched on here, the MAIL_* lines of the environment file are used.
 */
final class Messaging
{
    private const SECRETS = ['mail.password', 'sms.api_key'];

    /** @return array{enabled: bool, host: string, port: int, username: string, password: string, from: string} */
    public static function mail(): array
    {
        $saved = self::read('mail');

        return [
            'enabled' => ($saved['enabled'] ?? '') === '1',
            'host' => $saved['host'] ?? '',
            'port' => (int) ($saved['port'] ?? 465),
            'username' => $saved['username'] ?? '',
            'password' => $saved['password'] ?? '',
            'from' => $saved['from'] ?? '',
        ];
    }

    /** @return array{enabled: bool, api_key: string, sender_id: string} */
    public static function sms(): array
    {
        $saved = self::read('sms');

        return [
            'enabled' => ($saved['enabled'] ?? '') === '1',
            'api_key' => $saved['api_key'] ?? '',
            'sender_id' => $saved['sender_id'] ?? '',
        ];
    }

    public static function smsReady(): bool
    {
        $sms = self::sms();

        return $sms['enabled'] && $sms['api_key'] !== '' && $sms['sender_id'] !== '';
    }

    /**
     * Saves one group of settings. A secret left blank keeps what is saved, because it is never sent back to the screen.
     *
     * @param  'mail'|'sms'  $group
     * @param  array<string, string|int|bool|null>  $values
     */
    public static function save(string $group, array $values, int $actorId): void
    {
        DB::transaction(function () use ($group, $values, $actorId): void {
            foreach ($values as $key => $value) {
                $name = $group.'.'.$key;
                $value = is_bool($value) ? ($value ? '1' : '0') : (string) $value;
                if (in_array($name, self::SECRETS, true)) {
                    if ($value === '') {
                        continue;
                    }
                    $value = Crypt::encryptString($value);
                }
                DB::table('platform_settings')->updateOrInsert(['name' => $name], ['value' => $value, 'updated_at' => now()]);
            }
            // What was set, never the secrets themselves.
            AuditLog::append('platform.'.$group.'_settings_saved', 'platform_setting', 0, null, $actorId, [
                'enabled' => (bool) ($values['enabled'] ?? false),
            ]);
        });
    }

    /** Points the mailer at the server saved on screen. Runs when the mail manager is first asked for. */
    public static function applyMail(): void
    {
        $mail = self::mail();
        if (! $mail['enabled']) {
            return;
        }

        config([
            'mail.default' => 'smtp',
            'mail.mailers.smtp' => [
                ...(array) config('mail.mailers.smtp'),
                'url' => null,
                // Port 465 is encrypted from the first byte; other ports switch to encryption with STARTTLS.
                'scheme' => $mail['port'] === 465 ? 'smtps' : 'smtp',
                'host' => $mail['host'],
                'port' => $mail['port'],
                'username' => $mail['username'],
                'password' => $mail['password'],
                'timeout' => 15,
            ],
            'mail.from' => ['address' => $mail['from'] ?: $mail['username'], 'name' => config('app.name')],
        ]);
    }

    /** @return array<string, string> */
    private static function read(string $group): array
    {
        $values = [];
        foreach (DB::table('platform_settings')->where('name', 'like', $group.'.%')->pluck('value', 'name') as $name => $value) {
            if (in_array($name, self::SECRETS, true)) {
                try {
                    $value = Crypt::decryptString($value);
                } catch (DecryptException) {
                    // The application key has changed, so it has to be typed in again.
                    $value = '';
                }
            }
            $values[substr($name, strlen($group) + 1)] = $value;
        }

        return $values;
    }
}
