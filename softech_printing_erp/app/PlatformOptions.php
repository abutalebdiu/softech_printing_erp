<?php

namespace App;

use Illuminate\Support\Facades\DB;

/**
 * The platform owner's choices (admin/settings), kept in `platform_settings`: whether a shop on the free trial opens
 * without waiting for approval, and the WhatsApp number offered for support.
 */
final class PlatformOptions
{
    /** Used until the platform owner saves another number, or none. */
    public const WHATSAPP = '01779325718';

    private const AUTO_TRIAL = 'trial.auto_approve';

    private const SUPPORT_WHATSAPP = 'support.whatsapp';

    /** A page asks for these several times, so they are read once for a request. */
    private const REQUEST_KEY = 'platform_options';

    public static function autoApprovesTrials(): bool
    {
        return (self::saved()[self::AUTO_TRIAL] ?? '0') === '1';
    }

    /** The number as it is typed in Bangladesh; empty when support by WhatsApp is not offered. */
    public static function whatsApp(): string
    {
        return self::saved()[self::SUPPORT_WHATSAPP] ?? self::WHATSAPP;
    }

    /** A chat with that number, or null when there is none. */
    public static function whatsAppUrl(): ?string
    {
        $number = self::whatsApp();

        return $number === '' ? null : 'https://wa.me/88'.$number;
    }

    /** @param string $whatsApp as BulkSms::mobile() gives it, or empty to offer none */
    public static function save(bool $autoTrial, string $whatsApp, int $actorId): void
    {
        DB::transaction(function () use ($actorId, $autoTrial, $whatsApp): void {
            foreach ([self::AUTO_TRIAL => $autoTrial ? '1' : '0', self::SUPPORT_WHATSAPP => $whatsApp] as $name => $value) {
                DB::table('platform_settings')->updateOrInsert(['name' => $name], ['value' => $value, 'updated_at' => now()]);
            }
            AuditLog::append('platform.options_saved', 'platform_setting', 0, null, $actorId, [
                'auto_approve_trial' => $autoTrial, 'whatsapp' => $whatsApp,
            ]);
        });
        request()->attributes->remove(self::REQUEST_KEY);
    }

    /** @return array<string, string> */
    private static function saved(): array
    {
        $known = request()->attributes->get(self::REQUEST_KEY);
        if (is_array($known)) {
            return $known;
        }

        $saved = DB::table('platform_settings')->whereIn('name', [self::AUTO_TRIAL, self::SUPPORT_WHATSAPP])->pluck('value', 'name')->all();
        request()->attributes->set(self::REQUEST_KEY, $saved);

        return $saved;
    }
}
