<?php

namespace App\Http\Middleware;

use App\SalesInvoices;
use App\SubscriptionAccess;
use App\WorkspaceAccess;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureSalesInvoiceAccess
{
    /** Making a bill and receiving its money, which everyone who works in the shop may do. Refunds and voids are not here. */
    private const COUNTER_WORK = ['invoices.index', 'invoices.counter', 'invoices.counter.lookup', 'invoices.counter.post', 'invoices.jobs',
        'invoices.preview', 'invoices.post', 'invoices.show', 'invoices.receive'];

    /** Pages a shop can still open after its plan has run out. They only read. */
    private const READABLE_AFTER_EXPIRY = ['invoices.index', 'invoices.show', 'reports.sales', 'reports.dues', 'exports.invoices', 'exports.dues',
        'exports.invoices.xlsx', 'exports.dues.xlsx', 'exports.sales.xlsx'];

    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $workspace = WorkspaceAccess::selected($request);
        abort_if($workspace === null, 404);
        $term = SubscriptionAccess::effective($workspace->tenant_id);
        if (! SalesInvoices::canAccess($request->user(), $workspace->tenant_id, $term)
            && ! ($request->routeIs(self::COUNTER_WORK) && SalesInvoices::canTakeMoney($request->user(), $workspace->tenant_id, $term))) {
            abort_unless($request->isMethod('GET') && $request->routeIs(self::READABLE_AFTER_EXPIRY)
                && SalesInvoices::canReadAfterExpiry($request->user(), $workspace->tenant_id), 403);
            $request->attributes->set('salesReadOnly', true);
        }
        $request->attributes->set('salesWorkspace', $workspace);

        $response = $next($request);
        if ($request->routeIs('invoices.receive', 'invoices.refund.post', 'invoices.void.post', 'invoices.counter.post', 'expenses.post', 'expenses.reverse.post', 'cash-shifts.open', 'cash-shifts.close', 'inventory.*', 'bank-reconciliation.confirm', 'payroll.*') && $response->isRedirection() && $request->session()->has('errors')) {
            $request->session()->forget('_old_input');
        }
        $response->headers->add(['Cache-Control' => 'private, no-store', 'Referrer-Policy' => 'no-referrer']);

        return $response;
    }
}
