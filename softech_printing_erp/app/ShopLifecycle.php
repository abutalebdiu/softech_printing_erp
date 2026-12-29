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
            ->map(fn (object $entry): array => [
                'event' => $entry->event_code,
                'reason' => json_decode($entry->changes ?? '[]', true)['reason'] ?? null,
                'actor' => $entry->actor,
                'at' => $entry->created_at,
            ]);
    }
}
