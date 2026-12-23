<?php

namespace App;

use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

/**
 * The record of things a shop used or was given under a subscription (usage_logs). Rows are only ever
 * added: nothing here updates or deletes one. The event key is what makes a record safe to write twice,
 * because a second write with the same key for the same shop is ignored.
 */
final class UsageLog
{
    /** Every metric that is written today, with the module that owns it. */
    public const METRICS = [
        'coupon_redeemed' => 'M01',
        'voter_slip_printed' => 'M09',
    ];

    public static function record(int $tenantId, ?int $subscriptionId, string $metric, string $eventKey, string $units = '1', ?CarbonInterface $at = null): void
    {
        DB::table('usage_logs')->insertOrIgnore([
            'tenant_id' => $tenantId,
            'subscription_id' => $subscriptionId,
            'module_code' => self::METRICS[$metric],
            'metric' => $metric,
            'units' => $units,
            'occurred_at' => $at ?? now(),
            'event_key' => $eventKey,
            'created_at' => now(),
        ]);
    }
}
