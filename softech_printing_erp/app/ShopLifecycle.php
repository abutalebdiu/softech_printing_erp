<?php

namespace App;

use App\Http\Middleware\EnsurePlatformSecondFactor;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

final class ShopLifecycle
{
    public const STATUSES = ['pending', 'active', 'suspended', 'archived'];

    public const ACTIONS = [
        'suspend' => ['from' => 'active', 'to' => 'suspended', 'event' => 'tenant.suspended'],
        'reactivate' => ['from' => 'suspended', 'to' => 'active', 'event' => 'tenant.reactivated'],
        'archive' => ['from' => 'suspended', 'to' => 'archived', 'event' => 'tenant.archived'],
    ];

    public const EVENTS = ['tenant.registered', 'tenant.verified', 'tenant.suspended', 'tenant.reactivated', 'tenant.archived'];

    /**
     * A platform reviewer who works in the shop cannot decide its status. An invitation alone does not count,
     * otherwise any owner could shield a shop by inviting the reviewers. The super admin is never held back.
     */
    public static function isInsider(User $actor, int $tenantId): bool
    {
        return ! $actor->isSuperAdmin() && DB::table('memberships')->where('tenant_id', $tenantId)->where('user_id', $actor->getKey())
            ->whereIn('status', ['active', 'suspended'])->exists();
    }

    /** @return list<string> */
    public static function actionsFrom(string $status): array
    {
        return array_keys(array_filter(self::ACTIONS, fn (array $rule): bool => $rule['from'] === $status));
    }

    public static function change(Request $request, string $slug, string $action, string $reason): void
    {
        $rule = self::ACTIONS[$action];
        $actorId = $request->user()->getKey();

        DB::transaction(function () use ($actorId, $reason, $request, $rule, $slug): void {
            $actor = User::query()->lockForUpdate()->findOrFail($actorId);
            abort_unless($actor->canReviewShops() && EnsurePlatformSecondFactor::confirmedFor($actor, $request->session()), 403);

            $tenant = DB::table('tenants')->where('slug', $slug)->lockForUpdate()->first(['id', 'status']);
            abort_if($tenant === null, 404);
            abort_if(self::isInsider($actor, $tenant->id), 403);

            if ($tenant->status === $rule['to']) {
                return;
            }

            abort_unless($tenant->status === $rule['from'], 409);

            DB::table('tenants')->where('id', $tenant->id)->update(['status' => $rule['to'], 'updated_at' => now()]);

            AuditLog::append($rule['event'], 'tenant', $tenant->id, $tenant->id, $actor->getKey(), [
                'previous_status' => $rule['from'],
                'status' => $rule['to'],
                'reason' => $reason,
            ]);
        }, 3);
    }

    /**
     * Approves a new shop: it becomes active with the usual services, and the free trial it asked for starts now.
     * Approving a shop that is already approved changes nothing.
     */
    public static function verify(Request $request, string $slug): void
    {
        $actorId = $request->user()->getKey();

        DB::transaction(function () use ($actorId, $request, $slug): void {
            $reviewer = User::query()->lockForUpdate()->findOrFail($actorId);
            abort_unless($reviewer->canReviewShops() && EnsurePlatformSecondFactor::confirmedFor($reviewer, $request->session()), 403);

            $tenant = DB::table('tenants')->where('slug', $slug)->lockForUpdate()->first(['id', 'status', 'verified_at']);
            abort_if($tenant === null, 404);

            if ($tenant->status === 'active' && $tenant->verified_at !== null) {
                return;
            }

            abort_unless($tenant->status === 'pending' && $tenant->verified_at === null, 409);

            self::activate($tenant->id, (int) $reviewer->getKey(), automatic: false);

            // Approving the shop lets its owner in as well, so that one decision is enough.
            $owner = self::registrant($tenant->id);
            if ($owner !== null) {
                UserAccounts::approve($owner, (int) $reviewer->getKey());
            }
            // Only once everything is saved, and after the reply, so that a slow gateway does not hold up the page.
            DB::afterCommit(fn () => defer(fn () => self::textApproval((int) $tenant->id)));
        }, 3);
    }

    /** The account that registered the shop, as its history names it. */
    public static function registrant(int $tenantId): ?User
    {
        $id = DB::table('audit_logs')->where('tenant_id', $tenantId)->where('event_code', 'tenant.registered')->orderBy('id')->value('user_id');

        return $id === null ? null : User::query()->find($id);
    }

    /**
     * Texts the owner that the shop is open, when the platform owner has set up SMS. Always in Bangla: a masking sender
     * ID takes nothing else.
     *
     * @return int|null the gateway's response code; null when there is no gateway, open shop or mobile number
     */
    public static function textApproval(int $tenantId): ?int
    {
        if (! Messaging::smsReady() || DB::table('tenants')->where('id', $tenantId)->value('status') !== 'active') {
            return null;
        }
        $owner = self::registrant($tenantId);
        $mobile = $owner === null ? null : BulkSms::mobile((string) $owner->phone);

        return $mobile === null ? null
            : BulkSms::send($mobile, trans('messaging.shop_approved_sms', [], 'bn'), 'shop_approved', (int) $owner->getKey(), $tenantId);
    }

    /**
     * Opens the shops of this owner that wait with a free trial, when the platform owner has switched that on
     * (admin/settings). Only once the owner's email counts as verified: while verification is on, no shop opens for an
     * address nobody reads. An owner who still waits for approval keeps waiting with their shop.
     * A shop that sent a payment keeps waiting: a person has to match the money.
     */
    public static function openWaitingTrials(User $owner): void
    {
        if (! PlatformOptions::autoApprovesTrials() || ! $owner->hasVerifiedEmail() || $owner->status !== 'active' || $owner->isAwaitingApproval()) {
            return;
        }

        foreach (WorkspaceAccess::ownedShops($owner)->where('tenants.status', 'pending')->pluck('tenants.id') as $id) {
            DB::transaction(function () use ($id, $owner): void {
                $tenant = DB::table('tenants')->where('id', $id)->where('status', 'pending')->whereNull('verified_at')->lockForUpdate()->first(['id']);
                if ($tenant !== null && SubscriptionAccess::requestedTrial($tenant->id) !== null) {
                    self::activate($tenant->id, (int) $owner->getKey(), automatic: true);
                }
            }, 3);
        }
    }

    /**
     * Makes a waiting shop active. Run inside a transaction that holds the shop's row. An automatic opening has no
     * reviewer: the history then names nobody, and the owner stands behind what is added to the new shop.
     */
    private static function activate(int $tenantId, int $actorId, bool $automatic): void
    {
        $verifiedAt = now();
        $updated = DB::table('tenants')->where('id', $tenantId)->where('status', 'pending')->whereNull('verified_at')
            ->update(['status' => 'active', 'verified_at' => $verifiedAt, 'updated_at' => $verifiedAt]);
        abort_unless($updated === 1, 409);
        ShopDefaults::add($tenantId, $actorId);
        SubscriptionAccess::startRequestedTrial($tenantId, $actorId);

        AuditLog::append('tenant.verified', 'tenant', $tenantId, $tenantId, $automatic ? null : $actorId, [
            'previous_status' => 'pending',
            'status' => 'active',
            'verified_at' => $verifiedAt->toDateTimeString(),
            ...($automatic ? ['automatic' => true] : []),
        ]);
    }

    /** Turns a new shop down: it is closed without ever opening. */
    public static function decline(Request $request, string $slug, string $reason): void
    {
        $actorId = $request->user()->getKey();

        DB::transaction(function () use ($actorId, $reason, $request, $slug): void {
            $actor = User::query()->lockForUpdate()->findOrFail($actorId);
            abort_unless($actor->canReviewShops() && EnsurePlatformSecondFactor::confirmedFor($actor, $request->session()), 403);

            $tenant = DB::table('tenants')->where('slug', $slug)->lockForUpdate()->first(['id', 'status']);
            abort_if($tenant === null, 404);
            abort_if(self::isInsider($actor, $tenant->id), 403);
            abort_unless($tenant->status === 'pending', 409);

            DB::table('tenants')->where('id', $tenant->id)->update(['status' => 'archived', 'updated_at' => now()]);
            AuditLog::append('tenant.archived', 'tenant', $tenant->id, $tenant->id, $actor->getKey(), [
                'previous_status' => 'pending', 'status' => 'archived', 'reason' => $reason,
            ]);
        }, 3);
    }

    /** @return Collection<int, array{event: string, reason: ?string, actor: ?string, at: string}> */
    public static function history(int $tenantId): Collection
    {
        return DB::table('audit_logs')->leftJoin('users', 'users.id', '=', 'audit_logs.user_id')
            ->where('audit_logs.tenant_id', $tenantId)
            ->where('audit_logs.subject_type', 'tenant')
            ->whereIn('audit_logs.event_code', self::EVENTS)
            ->orderByDesc('audit_logs.id')
            ->limit(20)
            ->get(['audit_logs.event_code', 'audit_logs.changes', 'audit_logs.created_at', 'users.name as actor'])
            ->map(function (object $entry): array {
                $changes = json_decode($entry->changes ?? '[]', true);

                return [
                    'event' => $entry->event_code,
                    'reason' => ($changes['automatic'] ?? false) === true ? __('shop_lifecycle.automatic') : $changes['reason'] ?? null,
                    'actor' => $entry->actor,
                    'at' => $entry->created_at,
                ];
            });
    }
}
