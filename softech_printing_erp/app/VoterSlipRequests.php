<?php

namespace App;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * A shop's request for the voter slip work: it sends the fee and says by which wallet and from which number. The
 * platform owner calls that number and approves (App\VoterSlips::record), which is also what marks the request
 * approved. Asking alone gives nothing.
 */
final class VoterSlipRequests
{
    public const PENDING = 'pending';

    public const APPROVED = 'approved';

    public const REJECTED = 'rejected';

    /** The fee until the platform owner sets another. */
    public const DEFAULT_FEE = '199.00';

    private const FEE_SETTING = 'voter_slip_fee';

    public static function table(): Builder
    {
        return DB::table('voter_slip_requests');
    }

    public static function fee(): string
    {
        return Money::decimal((string) (DB::table('platform_settings')->where('name', self::FEE_SETTING)->value('value') ?? self::DEFAULT_FEE));
    }

    public static function setFee(string $amount, int $actorId): void
    {
        DB::transaction(function () use ($amount, $actorId): void {
            DB::table('platform_settings')->updateOrInsert(['name' => self::FEE_SETTING], ['value' => Money::decimal($amount), 'updated_at' => now()]);
            AuditLog::append('platform.voter_slip_fee_set', 'platform_setting', 0, null, $actorId, ['amount' => Money::decimal($amount)]);
        });
    }

    /**
     * What the owner's dashboard shows: the fee, where the last request stands, and the last day when the work is on.
     *
     * @param  object  $workspace  the owner's selected shop
     * @return array<string, mixed>
     */
    public static function card(object $workspace): array
    {
        $tenantId = (int) $workspace->tenant_id;
        $authorization = VoterSlips::authorization($tenantId);
        $running = ($authorization['state'] ?? null) === 'active';
        // While the work is on there is nothing to pay, so nothing more is read.
        $latest = $running ? null : self::latestFor($tenantId);
        $paying = ! $running && $latest?->state !== self::PENDING;

        return [
            'fee' => $running ? null : self::fee(),
            'runningUntil' => $running ? $authorization['valid_to'] : null,
            'latest' => $latest === null ? null : [
                'state' => $latest->state, 'amount' => Money::decimal((string) $latest->amount), 'wallet' => $latest->wallet,
                'sender' => $latest->sender_number, 'note' => $latest->decision_note,
            ],
            'instructions' => $paying ? SitePages::view(SitePages::PAYMENT_PAGE, app()->getLocale()) : null,
            'submitUrl' => route('subscription.voter-slip.store', $workspace->slug),
            'openUrl' => route('voter-slips.show'),
        ];
    }

    /**
     * Records that a shop paid and wants a call. A shop has one request waiting at a time, and none while the work
     * is on. The fee it was shown must still be the fee.
     *
     * @param  array{wallet: string, sender_number: string, expected_amount: string}  $details
     */
    public static function ask(int $tenantId, int $actorId, array $details): void
    {
        DB::transaction(function () use ($tenantId, $actorId, $details): void {
            DB::table('tenants')->where('id', $tenantId)->lockForUpdate()->firstOrFail();
            if ((VoterSlips::authorization($tenantId)['state'] ?? null) === 'active') {
                throw ValidationException::withMessages(['voter_slip' => __('requests.voter_running')]);
            }
            if (self::table()->where('tenant_id', $tenantId)->where('state', self::PENDING)->exists()) {
                throw ValidationException::withMessages(['voter_slip' => __('requests.voter_pending_exists')]);
            }
            $fee = self::fee();
            if (Money::minor($details['expected_amount']) !== Money::minor($fee)) {
                throw ValidationException::withMessages(['voter_slip' => __('requests.amount_changed')]);
            }

            $now = now();
            $id = self::table()->insertGetId([
                'tenant_id' => $tenantId, 'submitted_by' => $actorId, 'amount' => $fee, 'wallet' => $details['wallet'],
                'sender_number' => $details['sender_number'], 'state' => self::PENDING, 'created_at' => $now, 'updated_at' => $now,
            ]);
            AuditLog::append('voter_slip.requested', 'voter_slip_request', $id, $tenantId, $actorId, ['amount' => $fee]);
        }, 3);
    }

    public static function pendingFor(int $tenantId): ?object
    {
        return self::table()->where('tenant_id', $tenantId)->where('state', self::PENDING)->orderByDesc('id')->first();
    }

    public static function latestFor(int $tenantId): ?object
    {
        return self::table()->where('tenant_id', $tenantId)->orderByDesc('id')->first();
    }

    /** Called when the approval is recorded: whatever the shop was waiting for has been answered. */
    public static function approve(int $tenantId, int $actorId): void
    {
        self::decide($tenantId, $actorId, self::APPROVED, null);
    }

    public static function reject(int $tenantId, int $actorId, ?string $reason): void
    {
        self::decide($tenantId, $actorId, self::REJECTED, $reason);
    }

    private static function decide(int $tenantId, int $actorId, string $state, ?string $note): void
    {
        $pending = self::table()->where('tenant_id', $tenantId)->where('state', self::PENDING)->lockForUpdate()->pluck('id');
        foreach ($pending as $id) {
            self::table()->where('id', $id)->update([
                'state' => $state, 'decision_note' => $note, 'decided_by' => $actorId, 'decided_at' => now(), 'updated_at' => now(),
            ]);
            AuditLog::append('voter_slip.request_'.$state, 'voter_slip_request', (int) $id, $tenantId, $actorId, $note === null ? [] : ['reason' => $note]);
        }
    }
}
