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
    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $workspace = WorkspaceAccess::selected($request);
        abort_if($workspace === null, 404);
        abort_unless(SalesInvoices::canAccess($request->user(), $workspace->tenant_id, SubscriptionAccess::effective($workspace->tenant_id)), 403);
        $request->attributes->set('salesWorkspace', $workspace);

        $response = $next($request);
        if ($request->routeIs('invoices.receive', 'invoices.refund.post', 'invoices.void.post', 'invoices.counter.post', 'expenses.post', 'expenses.reverse.post', 'cash-shifts.open', 'cash-shifts.close', 'inventory.*', 'bank-reconciliation.confirm') && $response->isRedirection() && $request->session()->has('errors')) {
            $request->session()->forget('_old_input');
        }
        $response->headers->add(['Cache-Control' => 'private, no-store', 'Referrer-Policy' => 'no-referrer']);

        return $response;
    }
}
