<?php

namespace App;

use Illuminate\Support\Facades\DB;

/**
 * The platform owner's choices (admin/settings), kept in `platform_settings`: whether a shop on the free trial opens
 * without waiting for approval, whether a new account must verify its email or be approved, the WhatsApp number
 * offered for support, the reminder that a plan is about to end, and the account of the day sent to shop owners.
 */
final class PlatformOptions
{
    /** Used until the platform owner saves another number, or none. */
    public const WHATSAPP = '01779325718';

    private const AUTO_TRIAL = 'trial.auto_approve';

    private const SUPPORT_WHATSAPP = 'support.whatsapp';

    private const EMAIL_VERIFICATION = 'account.email_verification';

    private const USER_APPROVAL = 'account.user_approval';

    private const REMINDER = 'reminder.enabled';

    private const REMINDER_DAYS = 'reminder.days';

    private const REMINDER_SMS = 'reminder.sms';

    private const REMINDER_RUN = 'reminder.last_run';

    private const SUMMARY = 'summary.enabled';

    private const SUMMARY_SMS = 'summary.sms';

    private const SUMMARY_RUN = 'summary.last_run';

    /** A page asks for these several times, so they are read once for a request. */
    private const REQUEST_KEY = 'platform_options';

    public static function autoApprovesTrials(): bool
    {
        return (self::saved()[self::AUTO_TRIAL] ?? '0') === '1';
    }

    /** On until the platform owner switches it off. */
    public static function requiresEmailVerification(): bool
    {
        return (self::saved()[self::EMAIL_VERIFICATION] ?? '1') === '1';
    }

    /** Off until the platform owner switches it on. */
    public static function requiresUserApproval(): bool
    {
        return (self::saved()[self::USER_APPROVAL] ?? '0') === '1';
    }

    /** On until the platform owner switches it off. */
    public static function remindsEndingPlans(): bool
    {
        return (self::saved()[self::REMINDER] ?? '1') === '1';
    }

    /** How many days before the end of a plan its shop is reminded. */
    public static function reminderDays(): int
    {
        return (int) (self::saved()[self::REMINDER_DAYS] ?? 3);
    }

    /** Off until the platform owner switches it on: every SMS costs money. */
    public static function remindsBySms(): bool
    {
        return (self::saved()[self::REMINDER_SMS] ?? '0') === '1';
    }

    /** When the server's timer last ran the reminder, in UTC; null when it never has. */
    public static function reminderLastRun(): ?string
    {
        return DB::table('platform_settings')->where('name', self::REMINDER_RUN)->value('value');
    }

    public static function markReminderRun(): void
    {
        DB::table('platform_settings')->updateOrInsert(['name' => self::REMINDER_RUN], ['value' => now()->toDateTimeString(), 'updated_at' => now()]);
    }

    public static function saveReminders(bool $on, int $days, bool $sms, int $actorId): void
    {
        DB::transaction(function () use ($actorId, $days, $on, $sms): void {
            foreach ([self::REMINDER => $on ? '1' : '0', self::REMINDER_DAYS => (string) $days, self::REMINDER_SMS => $sms ? '1' : '0'] as $name => $value) {
                DB::table('platform_settings')->updateOrInsert(['name' => $name], ['value' => $value, 'updated_at' => now()]);
            }
            AuditLog::append('platform.reminders_saved', 'platform_setting', 0, null, $actorId, ['enabled' => $on, 'days' => $days, 'sms' => $sms]);
        });
        request()->attributes->remove(self::REQUEST_KEY);
    }

    /** On until the platform owner switches it off. */
    public static function sendsDaySummaries(): bool
    {
        return (self::saved()[self::SUMMARY] ?? '1') === '1';
    }

    /** Off until the platform owner switches it on: every SMS costs money. */
    public static function sendsDaySummarySms(): bool
    {
        return (self::saved()[self::SUMMARY_SMS] ?? '0') === '1';
    }

    /** When the server's timer last ran the day summary, in UTC; null when it never has. */
    public static function summaryLastRun(): ?string
    {
        return DB::table('platform_settings')->where('name', self::SUMMARY_RUN)->value('value');
    }

    public static function markSummaryRun(): void
    {
        DB::table('platform_settings')->updateOrInsert(['name' => self::SUMMARY_RUN], ['value' => now()->toDateTimeString(), 'updated_at' => now()]);
    }

    public static function saveSummaries(bool $on, bool $sms, int $actorId): void
    {
        DB::transaction(function () use ($actorId, $on, $sms): void {
            foreach ([self::SUMMARY => $on ? '1' : '0', self::SUMMARY_SMS => $sms ? '1' : '0'] as $name => $value) {
                DB::table('platform_settings')->updateOrInsert(['name' => $name], ['value' => $value, 'updated_at' => now()]);
            }
            AuditLog::append('platform.day_summaries_saved', 'platform_setting', 0, null, $actorId, ['enabled' => $on, 'sms' => $sms]);
        });
        request()->attributes->remove(self::REQUEST_KEY);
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
    public static function save(bool $autoTrial, bool $emailVerification, bool $userApproval, string $whatsApp, int $actorId): void
    {
        DB::transaction(function () use ($actorId, $autoTrial, $emailVerification, $userApproval, $whatsApp): void {
            $values = [
                self::AUTO_TRIAL => $autoTrial ? '1' : '0',
                self::EMAIL_VERIFICATION => $emailVerification ? '1' : '0',
                self::USER_APPROVAL => $userApproval ? '1' : '0',
                self::SUPPORT_WHATSAPP => $whatsApp,
            ];
            foreach ($values as $name => $value) {
                DB::table('platform_settings')->updateOrInsert(['name' => $name], ['value' => $value, 'updated_at' => now()]);
            }
            AuditLog::append('platform.options_saved', 'platform_setting', 0, null, $actorId, [
                'auto_approve_trial' => $autoTrial, 'email_verification' => $emailVerification, 'user_approval' => $userApproval,
                'whatsapp' => $whatsApp,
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

        $saved = DB::table('platform_settings')
            ->whereIn('name', [
                self::AUTO_TRIAL, self::EMAIL_VERIFICATION, self::USER_APPROVAL, self::SUPPORT_WHATSAPP,
                self::REMINDER, self::REMINDER_DAYS, self::REMINDER_SMS, self::SUMMARY, self::SUMMARY_SMS,
            ])
            ->pluck('value', 'name')->all();
        request()->attributes->set(self::REQUEST_KEY, $saved);

        return $saved;
    }
}
