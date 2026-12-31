<?php

namespace App;

use App\Models\User;
use App\Notifications\PlanEndingSoon;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Reminds a shop's owners, a few days ahead, that its plan is about to end (the plans:remind command). Each term is
 * reminded of once. A message that does not go is not tried again by itself: it stands in the history, where the
 * platform owner can send it again.
 */
final class PlanReminders
{
    public const KIND = 'plan_reminder';

    private const EVENT = 'subscription.reminder_sent';

    /** @return int how many shops were reminded */
    public static function send(): int
    {
        if (! PlatformOptions::remindsEndingPlans()) {
            return 0;
        }
        // So that "is mail on" is answered from the settings saved on screen.
        Messaging::applyMail();
        $mail = ! MessageLog::mailGoesNowhere();
        $sms = PlatformOptions::remindsBySms() && Messaging::smsReady();
        // With no way to send, nothing is marked: the reminder goes once a way is set up.
        if (! $mail && ! $sms) {
            return 0;
        }

        $reminded = 0;
        foreach (self::ending(PlatformOptions::reminderDays()) as $term) {
            $owners = TenantRoles::activeOwners((int) $term->tenant_id);
            foreach ($owners as $owner) {
                if ($mail) {
                    rescue(fn () => self::mail($owner, $term));
                }
                if ($sms) {
                    self::text($owner, $term);
                }
            }
            if ($owners->isNotEmpty()) {
                AuditLog::append(self::EVENT, 'subscription', (int) $term->id, (int) $term->tenant_id, null, ['ends_at' => $term->ends_at]);
                $reminded++;
            }
        }

        return $reminded;
    }

    /**
     * Sends one reminder again, to someone who still owns the shop and while nothing has been bought after the term.
     *
     * @return int|null the gateway's response code, {@see BulkSms::SENT} for mail; null when there is nothing to send
     */
    public static function resend(User $owner, int $tenantId, string $channel): ?int
    {
        $term = SubscriptionAccess::effective($tenantId);
        if ($term === null || SubscriptionAccess::scheduled($tenantId) !== null || ! TenantRoles::activeOwners($tenantId)->contains($owner)) {
            return null;
        }
        if ($channel === MessageLog::SMS) {
            return Messaging::smsReady() ? self::text($owner, $term) : null;
        }
        self::mail($owner, $term);

        return BulkSms::SENT;
    }

    /**
     * Running terms of open shops that end within so many days, with nothing bought or waiting to be approved after
     * them, and not reminded of yet.
     *
     * @return Collection<int, object>
     */
    private static function ending(int $days): Collection
    {
        return SubscriptionAccess::current()->where('ends_at', '<=', now()->addDays($days))
            ->whereExists(fn (Builder $query) => $query->selectRaw('1')->from('tenants')
                ->whereColumn('tenants.id', 'subscriptions.tenant_id')->where('tenants.status', 'active'))
            ->orderBy('id')->get(['id', 'tenant_id', 'ends_at'])
            ->filter(fn (object $term): bool => (int) SubscriptionAccess::effective((int) $term->tenant_id)?->id === (int) $term->id
                && SubscriptionAccess::scheduled((int) $term->tenant_id) === null
                && ! DB::table('subscription_payments')->where('tenant_id', $term->tenant_id)->where('state', 'pending')->exists()
                && ! DB::table('audit_logs')->where('tenant_id', $term->tenant_id)->where('subject_type', 'subscription')
                    ->where('subject_ref', (string) $term->id)->where('event_code', self::EVENT)->exists())
            ->values();
    }

    private static function mail(User $owner, object $term): void
    {
        $shop = DB::table('tenants')->where('id', $term->tenant_id)->first(['name_bn', 'name_en']);
        MessageLog::mail(self::KIND, $owner->email, (int) $owner->getKey(), (int) $term->tenant_id,
            fn () => $owner->notify(new PlanEndingSoon($shop->name_bn, $shop->name_en, self::day($term->ends_at))));
    }

    /** Always in Bangla: a masking sender ID takes nothing else. */
    private static function text(User $owner, object $term): ?int
    {
        $mobile = BulkSms::mobile((string) $owner->phone);

        return $mobile === null ? null : BulkSms::send($mobile, trans('reminders.sms', ['date' => self::day($term->ends_at)], 'bn'),
            self::KIND, (int) $owner->getKey(), (int) $term->tenant_id);
    }

    private static function day(string $utc): string
    {
        return CarbonImmutable::parse($utc, 'UTC')->setTimezone(Cashbook::TIMEZONE)->format('d-m-Y');
    }
}
