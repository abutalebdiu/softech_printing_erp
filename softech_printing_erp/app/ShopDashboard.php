<?php

namespace App;

use Brick\Math\BigDecimal;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Facades\DB;

/**
 * Figures for the shop dashboard of one selected branch. Every query is scoped to the tenant and branch.
 */
final class ShopDashboard
{
    public const RECENT_JOBS = 5;

    private const WAITING = ['received', 'processing', 'ready'];

    /**
     * @return array{salesToday: ?string, receivedToday: ?string, due: ?string, waitingJobs: ?int}
     */
    public static function today(object $workspace, bool $money, bool $jobs): array
    {
        $payments = $money ? self::payments($workspace) : null;

        return [
            'salesToday' => $money ? self::salesToday($workspace) : null,
            'receivedToday' => $payments['today'] ?? null,
            'due' => $money ? self::due($workspace, $payments['all']) : null,
            'waitingJobs' => $jobs ? ServiceJobs::query($workspace)->whereIn('service_jobs.status', self::WAITING)->count() : null,
        ];
    }

    /**
     * @return list<array{id: int, number: string, customer: ?string, service: ?string, more: int, status: string, priority: string, due: ?string, url: string}>
     */
    public static function recentJobs(object $workspace): array
    {
        $items = fn () => DB::table('job_items')->whereColumn('job_items.tenant_id', 'service_jobs.tenant_id')
            ->whereColumn('job_items.service_job_id', 'service_jobs.id');

        return ServiceJobs::query($workspace)
            ->leftJoin('customers', function (JoinClause $join): void {
                $join->on('customers.id', '=', 'service_jobs.customer_id')->on('customers.tenant_id', '=', 'service_jobs.tenant_id');
            })
            ->select(['service_jobs.id', 'service_jobs.job_no', 'service_jobs.status', 'service_jobs.priority', 'service_jobs.due_at', 'customers.name as customer_name'])
            ->selectSub($items()->orderBy('job_items.id')->limit(1)->select('job_items.description_snapshot'), 'first_service')
            ->selectSub($items()->selectRaw('COUNT(*)'), 'service_count')
            ->orderByDesc('service_jobs.id')->limit(self::RECENT_JOBS)->get()
            ->map(fn (object $job): array => [
                'id' => (int) $job->id, 'number' => $job->job_no, 'customer' => $job->customer_name, 'service' => $job->first_service,
                'more' => max(0, (int) $job->service_count - 1), 'status' => $job->status, 'priority' => $job->priority,
                'due' => $job->due_at === null ? null : Carbon::parse($job->due_at, 'UTC')->toIso8601String(),
                'url' => route('jobs.show', $job->id),
            ])->all();
    }

    /** Bills issued today minus bills voided today, the same way the sales report counts them. */
    private static function salesToday(object $workspace): string
    {
        [$start, $end] = self::day();
        $total = InvoicePayments::minorUnits('invoices.total');
        $minor = SalesInvoices::query($workspace)
            ->where(fn (Builder $query) => $query->where('invoices.issued_at', '>=', $start)->orWhere('invoices.voided_at', '>=', $start))
            ->selectRaw("COALESCE(SUM(CASE WHEN invoices.issued_at >= ? AND invoices.issued_at < ? THEN $total ELSE 0 END), 0)
                - COALESCE(SUM(CASE WHEN invoices.voided_at >= ? AND invoices.voided_at < ? THEN $total ELSE 0 END), 0) AS minor", [$start, $end, $start, $end])
            ->value('minor');

        return self::taka($minor);
    }

    /**
     * Receipts less refunds, in poisha, ever and today. One query gives both.
     *
     * @return array{all: string, today: string}
     */
    private static function payments(object $workspace): array
    {
        $signed = "CASE WHEN payments.direction = 'refund' THEN -1 ELSE 1 END * ".InvoicePayments::minorUnits('payments.amount');
        $sums = InvoicePayments::transactions($workspace)
            ->selectRaw("COALESCE(SUM($signed), 0) AS everything,
                COALESCE(SUM(CASE WHEN payments.paid_at >= ? AND payments.paid_at < ? THEN $signed ELSE 0 END), 0) AS today", self::day())
            ->first();

        return ['all' => (string) $sums->everything, 'today' => self::taka($sums->today)];
    }

    /** Posted invoice totals minus the receipts that remain after refunds. */
    private static function due(object $workspace, string $received): string
    {
        $invoiced = SalesInvoices::query($workspace)->where('invoices.state', 'posted')
            ->selectRaw('COALESCE(SUM('.InvoicePayments::minorUnits('invoices.total').'), 0) AS minor')->value('minor');

        return self::taka((string) BigDecimal::of((string) $invoiced)->minus($received));
    }

    /** @return array{string, string} the first moment of today in Bangladesh and of tomorrow, as stored */
    private static function day(): array
    {
        $day = CarbonImmutable::now(Cashbook::TIMEZONE)->startOfDay();

        return [$day->utc()->toDateTimeString(), $day->addDay()->utc()->toDateTimeString()];
    }

    private static function taka(mixed $minor): string
    {
        return (string) BigDecimal::of((string) $minor)->withPointMovedLeft(2)->toScale(2);
    }
}
