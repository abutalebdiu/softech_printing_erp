<?php

namespace App;

use App\Http\Middleware\EnsurePlatformSecondFactor;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Spatie\Permission\PermissionRegistrar;
use Throwable;

/**
 * Removes a shop for good: every record it made, its files, and the accounts that existed only for it. Only the
 * platform's owner can. What stays is one line in the audit history saying that it happened.
 */
final class ShopDeletion
{
    /**
     * Every table that holds a shop's rows, in an order the foreign keys allow: a row is removed before the row it
     * points at. A new table with a tenant_id belongs in this list; ShopDeletionTest fails until it is there.
     */
    public const TABLES = [
        'print_jobs', 'queue_tokens', 'bank_reconciliations', 'stock_movements', 'purchase_items', 'purchases', 'payroll_entries',
        'attendance', 'employees', 'expenses',
        'journal_lines', 'journal_entries', 'cash_shifts', 'payments', 'invoice_items', 'invoices', 'job_status_logs', 'job_items',
        'service_jobs', 'service_job_sequences', 'quotes', 'print_rate_cards', 'consent_records', 'customers', 'suppliers',
        'products', 'accounts', 'services', 'service_categories', 'template_versions', 'templates', 'template_categories',
        'ticket_messages', 'support_tickets', 'voter_slip_runs', 'voter_candidates', 'voters', 'voter_lists', 'voter_centres',
        'voter_slip_requests', 'memo_designs', 'equipment', 'print_agents', 'files', 'upload_sessions', 'upload_counters',
        'usage_logs', 'subscription_payments', 'subscriptions', 'coupons', 'memberships', 'model_has_roles',
        'model_has_permissions', 'roles', 'branches', 'site_pages', 'message_logs', 'audit_logs',
    ];

    /** Columns that point at a row of the same table, cleared first so that the rows can go in any order. */
    private const SELF_REFERENCES = ['accounts' => 'parent_id', 'journal_entries' => 'reversal_of_id', 'payments' => 'reversal_of_id'];

    /**
     * What deleting the shop would take with it, for the page that asks first.
     *
     * @return array{invoices: int, customers: int, jobs: int, files: int, accounts: list<string>, kept: list<string>}
     */
    public static function summary(int $tenantId, int $actorId): array
    {
        $count = fn (string $table): int => DB::table($table)->where('tenant_id', $tenantId)->count();
        $leaving = self::leaving($tenantId, $actorId)->orderBy('id')->get(['id', 'email']);

        return [
            'invoices' => $count('invoices'),
            'customers' => $count('customers'),
            'jobs' => $count('service_jobs'),
            'files' => $count('files'),
            'accounts' => $leaving->pluck('email')->all(),
            'kept' => self::members($tenantId)->whereKeyNot($leaving->modelKeys())->orderBy('id')->pluck('email')->all(),
        ];
    }

    /**
     * @return bool false when some of the shop's files could not be removed from the server
     */
    public static function delete(Request $request, string $slug): bool
    {
        $actorId = $request->user()->getKey();

        $tenantId = DB::transaction(function () use ($actorId, $request, $slug): int {
            $actor = User::query()->lockForUpdate()->findOrFail($actorId);
            abort_unless($actor->isSuperAdmin() && EnsurePlatformSecondFactor::confirmedFor($actor, $request->session()), 403);

            $tenant = DB::table('tenants')->where('slug', $slug)->lockForUpdate()->first(['id', 'slug', 'name_bn']);
            abort_if($tenant === null, 404);
            // Read before the memberships go.
            $leaving = self::leaving($tenant->id, (int) $actor->getKey())->get(['id', 'email']);

            foreach (self::SELF_REFERENCES as $table => $column) {
                DB::table($table)->where('tenant_id', $tenant->id)->update([$column => null]);
            }
            foreach (self::TABLES as $table) {
                DB::table($table)->where('tenant_id', $tenant->id)->delete();
            }
            DB::table('tenants')->where('id', $tenant->id)->delete();
            UserAccounts::erase($leaving);

            AuditLog::append('tenant.deleted', 'tenant', $tenant->id, null, (int) $actor->getKey(), [
                'slug' => $tenant->slug, 'name' => $tenant->name_bn, 'accounts' => $leaving->count(),
            ]);

            return (int) $tenant->id;
        }, 3);

        app(PermissionRegistrar::class)->forgetCachedPermissions();

        // Only now that the records are gone for certain.
        return self::removeFiles($tenantId);
    }

    private static function removeFiles(int $tenantId): bool
    {
        $folders = [
            ['transfer', (string) $tenantId],
            [ShopSettings::LOGO_DISK, (string) $tenantId],
            [VoterRecords::DISK, VoterRecords::folder($tenantId)],
        ];
        $removed = true;
        foreach ($folders as [$disk, $folder]) {
            try {
                $removed = Storage::disk($disk)->deleteDirectory($folder) && $removed;
            } catch (Throwable $error) {
                report($error);
                $removed = false;
            }
        }

        return $removed;
    }

    /** @return Builder<User> everyone who has ever been a member of the shop */
    private static function members(int $tenantId): Builder
    {
        return User::query()->whereExists(fn (QueryBuilder $query) => $query->selectRaw('1')->from('memberships')
            ->whereColumn('memberships.user_id', 'users.id')->where('memberships.tenant_id', $tenantId));
    }

    /**
     * The members who have nothing outside this shop. Platform staff and whoever is deleting always stay.
     *
     * @return Builder<User>
     */
    private static function leaving(int $tenantId, int $actorId): Builder
    {
        $elsewhere = fn (string $table, string $column): \Closure => fn (QueryBuilder $query) => $query->selectRaw('1')->from($table)
            ->whereColumn($table.'.'.$column, 'users.id')->where($table.'.tenant_id', '!=', $tenantId);

        return self::members($tenantId)->whereKeyNot($actorId)
            ->where('platform_super_admin', false)->where('platform_shop_reviewer', false)
            ->where('platform_plan_manager', false)->where('platform_billing_reviewer', false)
            ->whereNotExists($elsewhere('memberships', 'user_id'))
            ->whereNotExists($elsewhere('ticket_messages', 'author_user_id'))
            ->whereNotExists($elsewhere('support_tickets', 'assigned_user_id'));
    }
}
