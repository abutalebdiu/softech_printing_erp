<?php

namespace App;

use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class SubscriptionAccess
{
    public static function effective(int $tenantId): ?object
    {
        return self::current()->where('tenant_id', $tenantId)->orderByDesc('id')->first();
    }

    /** The last term of a shop whose plan has run out; null while a term is running, or when there never was one. */
    public static function lapsed(int $tenantId): ?object
    {
        if (self::effective($tenantId) !== null) {
            return null;
        }

        return DB::table('subscriptions')->where('tenant_id', $tenantId)->whereIn('state', ['trial', 'active', 'grace'])
            ->where('starts_at', '<=', now())->orderByDesc('ends_at')->orderByDesc('id')->first();
    }

    /** Terms that are running right now, for any shop. */
    public static function current(): Builder
    {
        $now = now();

        return DB::table('subscriptions')
            ->whereIn('state', ['trial', 'active', 'grace'])
            ->where('starts_at', '<=', $now)
            ->where('ends_at', '>', $now)
            ->where(fn (Builder $query): Builder => $query->where('state', '!=', 'trial')->orWhere('trial_ends_at', '>', $now));
    }

    public static function trialUsed(int $tenantId): bool
    {
        return DB::table('subscriptions')->where('tenant_id', $tenantId)->whereNotNull('trial_ends_at')->exists();
    }

    public static function scheduled(int $tenantId): ?object
    {
        return DB::table('subscriptions')->where('tenant_id', $tenantId)->where('state', 'active')
            ->where('starts_at', '>', now())->orderBy('starts_at')->orderBy('id')->first();
    }

    public static function limit(object $current, string $field): int
    {
        $currentLimit = (int) (self::terms($current)[$field] ?? 0);
        $scheduled = self::scheduled($current->tenant_id);

        return $scheduled === null ? $currentLimit : min($currentLimit, (int) (self::terms($scheduled)[$field] ?? 0));
    }

    public static function fits(int $tenantId, int $branches, int $staff): bool
    {
        return self::branchCount($tenantId) <= $branches && self::staffCount($tenantId) <= $staff;
    }

    public static function branchCount(int $tenantId): int
    {
        return DB::table('branches')->where('tenant_id', $tenantId)->whereNull('archived_at')->count();
    }

    public static function staffCount(int $tenantId): int
    {
        return DB::table('memberships')->where('tenant_id', $tenantId)->whereIn('status', ['active', 'invited'])->count();
    }

    public static function hasModule(?object $term, string $code): bool
    {
        return $term !== null && in_array($code, self::terms($term)['modules'], true);
    }

    /** @return array<string, mixed> */
    public static function terms(object $subscription): array
    {
        $terms = json_decode($subscription->terms_snapshot, true, flags: JSON_THROW_ON_ERROR);
        $modules = $terms['modules'] ?? [];
        $terms['modules'] = is_array($modules) ? PlanCatalog::moduleCodes($modules) : [];

        return $terms;
    }

    public static function startTrial(Request $request, string $shop, string $planCode): void
    {
        $actorId = $request->user()->getKey();
        $workspace = WorkspaceAccess::selected($request);
        abort_unless($workspace !== null && $workspace->slug === $shop, 404);

        DB::transaction(function () use ($actorId, $planCode, $request, $workspace): void {
            $actor = User::query()->lockForUpdate()->findOrFail($actorId);
            abort_unless($actor->status === 'active' && $actor->hasVerifiedEmail(), 403);

            $tenant = DB::table('tenants')->where('id', $workspace->tenant_id)->lockForUpdate()->firstOrFail();
            $currentWorkspace = WorkspaceAccess::selected($request);
            abort_unless(
                $tenant->status === 'active' && $currentWorkspace?->tenant_id === $tenant->id
                && WorkspaceAccess::ownedShops($actor)->where('tenants.id', $tenant->id)->exists(),
                404,
            );

            $current = self::effective($tenant->id);
            if ($current !== null && $current->state === 'trial' && (self::terms($current)['code'] ?? null) === $planCode) {
                return;
            }

            if ($current !== null || ! self::canStartTrial($tenant->id)) {
                throw ValidationException::withMessages(['plan_code' => __('This shop already has a plan or has used its trial.')]);
            }

            $plan = DB::table('plans')->where('code', $planCode)->where('status', 'active')->lockForUpdate()->first();
            if ($plan === null || $plan->trial_days < 1) {
                throw ValidationException::withMessages(['plan_code' => __('This plan has no available trial.')]);
            }

            if (! self::fits($tenant->id, $plan->branch_limit, $plan->staff_limit)) {
                throw ValidationException::withMessages(['plan_code' => __('This plan does not cover the current branches or staff.')]);
            }

            $startsAt = now();
            $endsAt = $startsAt->copy()->addDays($plan->trial_days);
            $terms = PlanCatalog::terms($plan, PlanCatalog::modulesForPlans([$plan->id])->get($plan->id, collect()));
            $subscriptionId = DB::table('subscriptions')->insertGetId([
                'tenant_id' => $tenant->id,
                'plan_id' => $plan->id,
                'state' => 'trial',
                'starts_at' => $startsAt,
                'ends_at' => $endsAt,
                'trial_ends_at' => $endsAt,
                'terms_snapshot' => json_encode($terms, JSON_THROW_ON_ERROR),
                'auto_renew' => false,
                'created_at' => $startsAt,
                'updated_at' => $startsAt,
            ]);

            AuditLog::append('subscription.trial_started', 'subscription', $subscriptionId, $tenant->id, $actor->getKey(), [
                'plan_code' => $plan->code,
                'ends_at' => $endsAt->toDateTimeString(),
            ]);
        }, 3);
    }

    public static function canStartTrial(int $tenantId): bool
    {
        return ! self::trialUsed($tenantId) && ! DB::table('subscriptions')->where('tenant_id', $tenantId)
            ->whereIn('state', ['active', 'grace'])->exists();
    }
}
