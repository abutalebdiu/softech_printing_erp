<?php

namespace App;

use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * The private link a shop gives a customer to see one job without signing in. Only a hash of the link's secret is
 * kept, so a link is shown once; making a new one stops the old one. It stops by itself a while after the work is
 * handed over or cancelled.
 */
final class JobTracking
{
    public const DAYS_AFTER_CLOSE = 30;

    public const TOKEN_LENGTH = 48;

    /** Makes a new link secret for the job, replacing any earlier one. */
    public static function issue(object $workspace, int $actor, int $job): string
    {
        return DB::transaction(function () use ($workspace, $actor, $job): string {
            $record = self::job($workspace, $job)->lockForUpdate()->firstOrFail();
            $expiry = self::expiry($record);
            if ($expiry !== null && $expiry->isPast()) {
                throw ValidationException::withMessages(['tracking' => __('jobs.tracking_closed')]);
            }
            $token = Str::random(self::TOKEN_LENGTH);
            self::job($workspace, $job)->update(['tracking_token_hash' => self::hash($token), 'tracking_expires_at' => $expiry]);
            AuditLog::append('job.tracking_link_created', 'service_job', $job, $workspace->tenant_id, $actor, ['branch_id' => $workspace->branch_id]);

            return $token;
        }, 3);
    }

    public static function revoke(object $workspace, int $actor, int $job): void
    {
        DB::transaction(function () use ($workspace, $actor, $job): void {
            $record = self::job($workspace, $job)->lockForUpdate()->firstOrFail();
            if ($record->tracking_token_hash === null) {
                return;
            }
            self::job($workspace, $job)->update(['tracking_token_hash' => null, 'tracking_expires_at' => null]);
            AuditLog::append('job.tracking_link_revoked', 'service_job', $job, $workspace->tenant_id, $actor, ['branch_id' => $workspace->branch_id]);
        }, 3);
    }

    /**
     * What the job's own page needs to know about its link. The link itself cannot be read back.
     *
     * @return array{active: bool, until: ?string, canShare: bool}
     */
    public static function state(object $workspace, int $job): array
    {
        $record = self::job($workspace, $job)->firstOrFail();
        $stops = $record->tracking_expires_at === null ? null : CarbonImmutable::parse($record->tracking_expires_at, 'UTC');
        $expiry = self::expiry($record);
        $active = $record->tracking_token_hash !== null && ($stops === null || $stops->isFuture());

        return [
            'active' => $active,
            'until' => $active ? $stops?->toIso8601String() : null,
            'canShare' => $expiry === null || $expiry->isFuture(),
        ];
    }

    /** When a link of this job stops: null while the work is still open. */
    private static function expiry(object $job): ?CarbonImmutable
    {
        if (ServiceJobs::FLOW[$job->status] !== []) {
            return null;
        }
        $closed = $job->status === 'delivered' ? $job->completed_at
            : DB::table('job_status_logs')->where('tenant_id', $job->tenant_id)->where('service_job_id', $job->id)
                ->where('to_status', 'cancelled')->where('from_status', '!=', 'cancelled')->orderByDesc('id')->value('created_at');

        return CarbonImmutable::parse($closed ?? $job->updated_at, 'UTC')->addDays(self::DAYS_AFTER_CLOSE);
    }

    /**
     * What the holder of a link may see, chosen field by field: no customer, staff, note or priority is ever read.
     * Null when the link does not work, whatever the reason.
     *
     * @return array{number: string, status: string, due: ?string, delivered: ?string,
     *     shop: array{name_bn: string, name_en: ?string, branch_bn: string, branch_en: ?string, address: ?string, phone: ?string},
     *     items: list<array{name_bn: string, name_en: ?string, unit: ?string, quantity: string}>,
     *     money: ?array{billed: bool, number: ?string, total: string, paid: ?string, due: ?string}}|null
     */
    public static function view(string $token): ?array
    {
        $job = DB::table('service_jobs')
            ->join('tenants', 'tenants.id', '=', 'service_jobs.tenant_id')
            ->join('branches', function (JoinClause $join): void {
                $join->on('branches.tenant_id', '=', 'service_jobs.tenant_id')->on('branches.id', '=', 'service_jobs.branch_id');
            })
            ->where('service_jobs.tracking_token_hash', self::hash($token))
            ->where(fn (Builder $query) => $query->whereNull('service_jobs.tracking_expires_at')->orWhere('service_jobs.tracking_expires_at', '>', now()))
            ->where('tenants.status', 'active')->where('branches.status', 'active')->whereNull('branches.archived_at')
            ->first(['service_jobs.id', 'service_jobs.tenant_id', 'service_jobs.branch_id', 'service_jobs.job_no', 'service_jobs.status',
                'service_jobs.due_at', 'service_jobs.completed_at', 'tenants.slug', 'tenants.name_bn', 'tenants.name_en',
                'branches.name_bn as branch_bn', 'branches.name_en as branch_en', 'branches.address', 'branches.phone']);
        if ($job === null) {
            return null;
        }
        // A shop whose plan has run out still keeps the promise made to its customers.
        $term = SubscriptionAccess::effective((int) $job->tenant_id) ?? SubscriptionAccess::lapsed((int) $job->tenant_id);
        if (! SubscriptionAccess::hasModule($term, 'M12')) {
            return null;
        }
        $items = DB::table('job_items')->where('tenant_id', $job->tenant_id)->where('service_job_id', $job->id)->orderBy('id')
            ->get(['description_snapshot', 'quantity', 'options'])
            ->map(function (object $line): array {
                $options = json_decode($line->options ?? '{}', true, flags: JSON_THROW_ON_ERROR);

                return ['name_bn' => $line->description_snapshot, 'name_en' => $options['name_en'] ?? null,
                    'unit' => $options['unit'] ?? null, 'quantity' => (string) $line->quantity];
            })->all();

        // The branch's own contact, or else what is printed at the top of the shop's bills.
        $profile = ShopSettings::letterhead((object) ['tenant_id' => $job->tenant_id, 'slug' => $job->slug]);
        [$own, $other] = app()->getLocale() === 'en' ? ['address_en', 'address_bn'] : ['address_bn', 'address_en'];

        return [
            'number' => $job->job_no, 'status' => $job->status, 'due' => $job->due_at, 'delivered' => $job->completed_at,
            'shop' => ['name_bn' => $job->name_bn, 'name_en' => $job->name_en, 'branch_bn' => $job->branch_bn, 'branch_en' => $job->branch_en,
                'address' => $job->address ?: ($profile[$own] ?? $profile[$other]), 'phone' => $job->phone ?: $profile['phone']],
            'items' => $items,
            'money' => $job->status === 'cancelled' ? null : self::money($job),
        ];
    }

    /**
     * The same figures the shop sees on the job: none for a shop without billing, the price of the work before there
     * is a bill, and the bill's total, collections and balance after it.
     *
     * @return ?array{billed: bool, number: ?string, total: string, paid: ?string, due: ?string}
     */
    private static function money(object $job): ?array
    {
        $workspace = (object) ['tenant_id' => (int) $job->tenant_id, 'branch_id' => (int) $job->branch_id];
        $state = JobBilling::states($workspace, [(int) $job->id])[(int) $job->id] ?? null;
        if ($state === null) {
            return null;
        }
        if ($state['state'] === JobBilling::UNBILLED) {
            return ['billed' => false, 'number' => null, 'total' => $state['amount'], 'paid' => null, 'due' => null];
        }
        $invoice = InvoicePayments::addBalance(SalesInvoices::query($workspace)->where('invoices.state', 'posted')
            ->where('invoices.service_job_id', $job->id)->select(['invoices.invoice_no', 'invoices.total']), $workspace)->first();
        $balance = InvoicePayments::balance($invoice);

        return ['billed' => true, 'number' => $invoice->invoice_no, 'total' => Money::decimal((string) $invoice->total),
            'paid' => $balance['received'], 'due' => $balance['due']];
    }

    private static function job(object $workspace, int $job): Builder
    {
        return ServiceJobs::query($workspace)->where('service_jobs.id', $job);
    }

    private static function hash(string $token): string
    {
        return hash('sha256', $token);
    }
}
