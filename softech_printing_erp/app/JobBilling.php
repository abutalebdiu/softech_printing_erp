<?php

namespace App;

use Brick\Math\BigDecimal;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/** What has been billed and collected for a job, so that work does not leave the shop without anyone noticing. */
final class JobBilling
{
    public const UNBILLED = 'unbilled';

    public const DUE = 'due';

    public const PAID = 'paid';

    /** Jobs carry their money only in a shop whose plan has sales and accounting. */
    public static function enabled(object $workspace): bool
    {
        return SubscriptionAccess::hasModule(SubscriptionAccess::effective($workspace->tenant_id), 'M13');
    }

    /**
     * Two queries for any number of jobs. A job with nothing to bill has no entry.
     *
     * @param  list<int>  $jobs  ids of jobs in this branch
     * @return array<int, array{state: string, amount: string}> what is still to be collected, by job
     */
    public static function states(object $workspace, array $jobs): array
    {
        if ($jobs === [] || ! self::enabled($workspace)) {
            return [];
        }

        $billed = InvoicePayments::addBalance(SalesInvoices::query($workspace)->where('invoices.state', 'posted')
            ->whereIn('invoices.service_job_id', $jobs)->select(['invoices.service_job_id', 'invoices.total']), $workspace)->get();
        $states = [];
        foreach ($billed as $invoice) {
            $due = InvoicePayments::balance($invoice)['due'];
            $states[(int) $invoice->service_job_id] = BigDecimal::of($due)->isPositive()
                ? ['state' => self::DUE, 'amount' => $due] : ['state' => self::PAID, 'amount' => '0.00'];
        }

        $rest = array_values(array_diff($jobs, array_keys($states)));
        if ($rest === []) {
            return $states;
        }
        $totals = [];
        foreach (DB::table('job_items')->where('tenant_id', $workspace->tenant_id)->whereIn('service_job_id', $rest)
            ->get(['service_job_id', 'quantity', 'unit_price']) as $line) {
            $total = $totals[$line->service_job_id] ?? BigDecimal::zero()->toScale(2);
            $totals[$line->service_job_id] = $total->plus(ServiceJobs::amount((string) $line->unit_price, (string) $line->quantity));
        }
        foreach ($totals as $job => $total) {
            if ($total->isPositive()) {
                $states[(int) $job] = ['state' => self::UNBILLED, 'amount' => (string) $total];
            }
        }

        return $states;
    }

    /** Narrows a job list to the work that was handed over with something to charge and no bill. */
    public static function deliveredUnbilled(Builder $jobs): Builder
    {
        return $jobs->where('service_jobs.status', 'delivered')
            ->whereNotExists(fn (Builder $query) => $query->selectRaw('1')->from('invoices')->where('invoices.state', 'posted')
                ->whereColumn('invoices.tenant_id', 'service_jobs.tenant_id')->whereColumn('invoices.service_job_id', 'service_jobs.id'))
            ->whereExists(fn (Builder $query) => $query->selectRaw('1')->from('job_items')
                ->whereColumn('job_items.tenant_id', 'service_jobs.tenant_id')->whereColumn('job_items.service_job_id', 'service_jobs.id')
                ->whereRaw(InvoicePayments::minorUnits('job_items.unit_price').' > 0'));
    }
}
