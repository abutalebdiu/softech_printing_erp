<?php

namespace App;

use App\Models\User;
use Closure;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * The record of the mail and SMS the platform tried to send, for its owner (admin/messaging/history). A message's text
 * is never kept: it can carry a reset link or a code, and whoever read it could take the account over. So sending one
 * again means making a new link or code, which goes only to the person it belongs to.
 */
final class MessageLog
{
    public const MAIL = 'mail';

    public const SMS = 'sms';

    /** Kinds that can be sent again. A test message is sent again from the settings page instead. */
    public const RESENDABLE = ['verify', 'password_reset', 'staff_invitation', 'password_code', 'shop_approved', PlanReminders::KIND, DaySummary::KIND];

    /** Kept instead of a sentence, so that it is read in the language of whoever looks. */
    public const MAIL_OFF = 'mail_off';

    /** Runs a send that throws when the mail server refuses, records how it went, and passes the failure on. */
    public static function mail(string $kind, string $recipient, ?int $userId, ?int $tenantId, Closure $send): void
    {
        try {
            $send();
        } catch (Throwable $exception) {
            self::record(self::MAIL, $kind, $recipient, $userId, $tenantId, $exception->getMessage());
            throw $exception;
        }
        self::record(self::MAIL, $kind, $recipient, $userId, $tenantId, self::mailGoesNowhere() ? self::MAIL_OFF : null);
    }

    public static function record(string $channel, string $kind, string $recipient, ?int $userId, ?int $tenantId, ?string $error): void
    {
        // Keeping the record must never break the sending it describes.
        rescue(fn () => DB::table('message_logs')->insert([
            'channel' => $channel, 'kind' => $kind, 'recipient' => Str::limit($recipient, 188),
            'user_id' => $userId, 'tenant_id' => $tenantId,
            'sent' => $error === null, 'error' => $error === null ? null : Str::limit($error, 497),
            'created_at' => now(),
        ]));
    }

    /** What went wrong, in the reader's language. */
    public static function reason(?string $error): ?string
    {
        if ($error === null) {
            return null;
        }
        if ($error === self::MAIL_OFF) {
            return __('messaging.mail_off');
        }
        if (preg_match('/\Asms:([0-9]+)\z/', $error, $found) === 1) {
            return trans('messaging.sms_codes')[(int) $found[1]] ?? __('messaging.sms_code', ['code' => $found[1]]);
        }

        return $error;
    }

    /**
     * Sends the same kind of message again to the same person, as their account stands now. What happens is recorded as
     * a message of its own.
     *
     * @param  object  $entry  a row of `message_logs`
     *
     * @throws ValidationException when there is nothing to send any more, or it did not go
     */
    public static function resend(object $entry): void
    {
        $user = $entry->user_id === null ? null : User::query()->find($entry->user_id);
        if (! in_array($entry->kind, self::RESENDABLE, true) || $user === null || ! $user->canSignIn()) {
            self::refuse('resend_gone');
        }

        $code = BulkSms::SENT;
        try {
            match ($entry->kind) {
                'verify' => $user->hasVerifiedEmail() ? self::refuse('resend_verified') : $user->sendEmailVerificationNotification(),
                'password_reset' => $user->sendPasswordResetNotification(Password::createToken($user)),
                'staff_invitation' => self::invitesStill($user, $entry->tenant_id)
                    ? StaffManagement::mailInvitation($user, (int) $entry->tenant_id)
                    : self::refuse('resend_gone'),
                'password_code' => $code = self::canText($user, $entry->recipient) ? PasswordCode::send($user) : self::refuse('resend_gone'),
                'shop_approved' => $code = ($entry->tenant_id === null ? null : ShopLifecycle::textApproval((int) $entry->tenant_id)) ?? self::refuse('resend_gone'),
                PlanReminders::KIND => $code = ($entry->tenant_id === null ? null : PlanReminders::resend($user, (int) $entry->tenant_id, $entry->channel))
                    ?? self::refuse('resend_gone'),
                DaySummary::KIND => $code = ($entry->tenant_id === null ? null
                    : DaySummary::resend($user, (int) $entry->tenant_id, $entry->channel, (string) $entry->created_at)) ?? self::refuse('resend_gone'),
            };
        } catch (ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            report($exception);
            self::refuse('resend_failed', Str::limit($exception->getMessage(), 300));
        }

        if ($code !== BulkSms::SENT) {
            self::refuse('resend_failed', (string) self::reason('sms:'.$code));
        }
        if ($entry->channel === self::MAIL && self::mailGoesNowhere()) {
            self::refuse('resend_failed', __('messaging.mail_off'));
        }
    }

    /** The log driver writes a message into a file on the server: nobody receives it. */
    public static function mailGoesNowhere(): bool
    {
        return config('mail.default') === 'log';
    }

    private static function invitesStill(User $user, ?int $tenantId): bool
    {
        return $tenantId !== null && ! $user->hasVerifiedEmail()
            && DB::table('memberships')->where('tenant_id', $tenantId)->where('user_id', $user->getKey())->where('status', 'invited')->exists();
    }

    /** A code is only of use to the number the account still has. */
    private static function canText(User $user, string $recipient): bool
    {
        return Messaging::smsReady() && $user->phone === $recipient;
    }

    private static function refuse(string $key, string $reason = ''): never
    {
        throw ValidationException::withMessages(['message' => __('messaging.'.$key, ['reason' => $reason])]);
    }
}
