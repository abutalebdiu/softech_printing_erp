<?php

namespace App;

use App\Http\Middleware\EnsurePlatformSecondFactor;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * M09, the restricted authorized voter slip module. A shop with a written authorization keeps its voter lists,
 * polling centres and candidates on the server and makes slips from them. A voter's name, parents, address, birth
 * date and the file a list came from are encrypted, each shop sees only its own, and a list is deleted when its
 * days are over or the authorization ends. The platform sees counts and candidates' names, never a voter.
 *
 * The authorization is not a plan module. A platform reviewer records it as an append-only audit event for the
 * shop (FR-09-01, 09-15), and the newest event decides. Nothing here can be reached from the public free tools.
 */
final class VoterSlips
{
    public const TIMEZONE = 'Asia/Dhaka';

    public const MODULE = 'M09';

    public const AUTHORIZATION = 'voter_slip_authorization';

    public const DATASET = 'voter_slip_dataset';

    public const CANDIDATE = 'voter_slip_candidate';

    public const RECORDED = 'voter_slip.authorization_recorded';

    public const REVOKED = 'voter_slip.authorization_revoked';

    public const IMPORTED = 'voter_slip.dataset_imported';

    public const WIPED = 'voter_slip.dataset_wiped';

    public const DOWNLOADED = 'voter_slip.dataset_downloaded';

    public const VOTER_REMOVED = 'voter_slip.voter_deleted';

    public const RESTORED = 'voter_slip.backup_restored';

    public const CANDIDATE_PRINTED = 'voter_slip.candidate_printed';

    public const METRIC = 'voter_slip_printed';

    /** Who in a shop may open the tool. Counter staff and operators cannot. */
    public const ROLES = [TenantRoles::OWNER, 'manager'];

    public const WIPE_REASONS = ['manual', 'expired', 'authorization_ended'];

    /** The most slips in one PDF, and the most days a reviewer may allow a list to be kept. */
    public const BATCH_LIMIT = 500;

    public const RETENTION_LIMIT = 365;

    public const CANDIDATE_NAME_LIMIT = 60;

    public static function today(): string
    {
        return now(self::TIMEZONE)->format('Y-m-d');
    }

    public static function canUse(User $user, int $tenantId): bool
    {
        return TenantRoles::assignments($tenantId, $user->getMorphClass())->where('model_has_roles.model_id', $user->getKey())
            ->whereIn('roles.name', self::ROLES)->exists();
    }

    /**
     * The newest authorization decision for a shop, or null when none was ever recorded.
     *
     * @return array{state: string, reference: ?string, authority: ?string, election: ?string, scope: ?string, valid_from: ?string, valid_to: ?string, retention_days: ?int, reason: ?string}|null
     */
    public static function authorization(int $tenantId): ?array
    {
        $decisions = fn (array $events) => DB::table('audit_logs')->where('tenant_id', $tenantId)->where('subject_type', self::AUTHORIZATION)
            ->whereIn('event_code', $events)->orderByDesc('id')->first(['event_code', 'changes']);
        $newest = $decisions([self::RECORDED, self::REVOKED]);
        if ($newest === null) {
            return null;
        }

        return self::describe($newest, $newest->event_code === self::REVOKED ? $decisions([self::RECORDED]) : $newest);
    }

    /**
     * The same decision for many shops, read in one query. A shop with no authorization on record is left out.
     *
     * @param  list<int>  $tenantIds
     * @return array<int, array{state: string, reference: ?string, authority: ?string, election: ?string, scope: ?string, valid_from: ?string, valid_to: ?string, retention_days: ?int, reason: ?string}>
     */
    public static function authorizations(array $tenantIds): array
    {
        return DB::table('audit_logs')->whereIn('tenant_id', $tenantIds)->where('subject_type', self::AUTHORIZATION)
            ->whereIn('event_code', [self::RECORDED, self::REVOKED])->orderByDesc('id')->get(['tenant_id', 'event_code', 'changes'])
            ->groupBy('tenant_id')
            ->map(fn (Collection $events): array => self::describe($events->first(), $events->firstWhere('event_code', self::RECORDED)))
            ->all();
    }

    /**
     * What the newest decision says today. A revoked authorization still shows the details that were recorded.
     *
     * @return array{state: string, reference: ?string, authority: ?string, election: ?string, scope: ?string, valid_from: ?string, valid_to: ?string, retention_days: ?int, reason: ?string}
     */
    private static function describe(object $newest, ?object $recorded): array
    {
        $revoked = $newest->event_code === self::REVOKED;
        $changes = json_decode($recorded?->changes ?? '[]', true) ?: [];
        $today = self::today();
        $state = match (true) {
            $revoked => 'revoked',
            ($changes['valid_to'] ?? '') < $today => 'expired',
            ($changes['valid_from'] ?? '') > $today => 'scheduled',
            default => 'active',
        };

        return [
            'state' => $state,
            'reference' => $changes['reference'] ?? null,
            'authority' => $changes['authority'] ?? null,
            'election' => $changes['election'] ?? null,
            'scope' => $changes['scope'] ?? null,
            'valid_from' => $changes['valid_from'] ?? null,
            'valid_to' => $changes['valid_to'] ?? null,
            'retention_days' => isset($changes['retention_days']) ? (int) $changes['retention_days'] : null,
            'reason' => $revoked ? (json_decode($newest->changes ?? '[]', true)['reason'] ?? null) : null,
        ];
    }

    /** The shop may type, load, download and print only while its authorization and its plan term are running. */
    public static function allows(int $tenantId): bool
    {
        return self::gate($tenantId)['allowed'];
    }

    public static function ensureAllowed(int $tenantId): void
    {
        abort_unless(self::allows($tenantId), 403);
    }

    /**
     * Where a shop stands today, as its pages need it.
     *
     * @return array{allowed: bool, planRunning: bool, state: ?string, validTo: ?string}
     */
    public static function gate(int $tenantId): array
    {
        $authorization = self::authorization($tenantId);
        $running = SubscriptionAccess::effective($tenantId) !== null;

        return [
            'allowed' => ($authorization['state'] ?? null) === 'active' && $running,
            'planRunning' => $running,
            'state' => $authorization['state'] ?? null,
            'validTo' => $authorization['valid_to'] ?? null,
        ];
    }

    /** @param array{reference: string, authority: string, election: string, scope: string, valid_from: string, valid_to: string, retention_days: int} $data */
    public static function record(Request $request, string $slug, array $data): void
    {
        self::decide($request, $slug, function (object $tenant, User $reviewer) use ($data): void {
            AuditLog::append(self::RECORDED, self::AUTHORIZATION, $tenant->id, $tenant->id, $reviewer->getKey(), [
                'reference' => $data['reference'],
                'authority' => $data['authority'],
                'election' => $data['election'],
                'scope' => $data['scope'],
                'valid_from' => $data['valid_from'],
                'valid_to' => $data['valid_to'],
                'retention_days' => (int) $data['retention_days'],
            ]);
        });
    }

    /** Withdraws an authorization. The shop's voter lists and the files they came from are deleted with it. */
    public static function revoke(Request $request, string $slug, string $reason): void
    {
        $tenantId = self::decide($request, $slug, function (object $tenant, User $reviewer) use ($reason): void {
            $current = self::authorization($tenant->id);
            abort_if($current === null, 409);
            if ($current['state'] === 'revoked') {
                return;
            }
            AuditLog::append(self::REVOKED, self::AUTHORIZATION, $tenant->id, $tenant->id, $reviewer->getKey(), ['reason' => $reason]);
        });
        VoterRecords::prune($tenantId);
    }

    /**
     * Locks the reviewer and the shop and checks again that the reviewer may decide, before anything is written.
     * A reviewer who works in the shop cannot authorize it for themselves.
     */
    private static function decide(Request $request, string $slug, callable $write): int
    {
        $actorId = $request->user()->getKey();

        return DB::transaction(function () use ($actorId, $request, $slug, $write): int {
            $reviewer = User::query()->lockForUpdate()->findOrFail($actorId);
            abort_unless($reviewer->canReviewShops() && EnsurePlatformSecondFactor::confirmedFor($reviewer, $request->session()), 403);

            $tenant = DB::table('tenants')->where('slug', $slug)->lockForUpdate()->first(['id', 'status']);
            abort_if($tenant === null, 404);
            abort_unless($tenant->status === 'active', 409);
            abort_if(ShopLifecycle::isInsider($reviewer, $tenant->id), 403);

            $write($tenant, $reviewer);

            return (int) $tenant->id;
        }, 3);
    }

    /**
     * FR-09-15: the first time a shop makes slips for a candidate, that is written down with the candidate's name.
     * How many were made stays with the runs and the usage record, as for any other slip.
     */
    public static function noteCandidate(int $tenantId, int $actorId, string $name): void
    {
        $known = DB::table('audit_logs')->where('tenant_id', $tenantId)->where('subject_type', self::CANDIDATE)->pluck('changes')
            ->contains(fn (string $changes): bool => (json_decode($changes, true)['candidate'] ?? null) === $name);
        if (! $known) {
            AuditLog::append(self::CANDIDATE_PRINTED, self::CANDIDATE, $tenantId, $tenantId, $actorId, ['candidate' => $name]);
        }
    }

    /**
     * What happened to a shop's authorization and to its voter lists, and whose candidate slips it made. Counts,
     * dates and candidates' names only.
     *
     * @return Collection<int, array{event: string, actor: ?string, at: string, details: array<string, mixed>}>
     */
    public static function history(int $tenantId): Collection
    {
        return DB::table('audit_logs')->leftJoin('users', 'users.id', '=', 'audit_logs.user_id')
            ->where('audit_logs.tenant_id', $tenantId)
            ->whereIn('audit_logs.subject_type', [self::AUTHORIZATION, self::DATASET, self::CANDIDATE])
            ->orderByDesc('audit_logs.id')->limit(20)
            ->get(['audit_logs.event_code', 'audit_logs.changes', 'audit_logs.created_at', 'users.name as actor'])
            ->map(fn (object $entry): array => [
                'event' => $entry->event_code,
                'actor' => $entry->actor,
                'at' => $entry->created_at,
                'details' => json_decode($entry->changes ?? '[]', true) ?: [],
            ]);
    }

    /**
     * The print batches of a shop, newest first: when, and how many slips. Nothing says whose slips they were.
     *
     * @return Collection<int, array{units: int, at: string}>
     */
    public static function batches(int $tenantId): Collection
    {
        return DB::table('usage_logs')->where('tenant_id', $tenantId)->where('metric', self::METRIC)
            ->orderByDesc('id')->limit(20)->get(['units', 'occurred_at'])
            ->map(fn (object $batch): array => ['units' => (int) $batch->units, 'at' => $batch->occurred_at]);
    }
}
