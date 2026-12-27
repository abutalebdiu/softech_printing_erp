<?php

namespace App\Http\Controllers;

use App\BankReconciliation;
use App\Cashbook;
use App\Http\Requests\ConfirmBankReconciliationRequest;
use App\InvoicePayments;
use App\ListQuery;
use App\Money;
use App\ShopExpenses;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class BankReconciliationController extends Controller
{
    public function index(Request $request): Response
    {
        $workspace = $this->workspace($request);
        $matched = $request->boolean('matched');
        $term = ListQuery::term($request);
        $sorts = ($matched ? ['matched' => 'desc'] : []) + ['date' => 'desc', 'amount' => 'desc'];
        $order = ListQuery::sort($request, $sorts, $matched ? 'matched' : 'date');
        $listing = ListQuery::contains(BankReconciliation::listing($workspace), $term, ['payments.external_ref', 'invoices.invoice_no']);
        $matched ? $listing->whereNotNull('bank_reconciliations.payment_id') : $listing->whereNull('bank_reconciliations.payment_id');
        if ($order['sort'] === 'amount') {
            $listing->orderByRaw(InvoicePayments::minorUnits('payments.amount').' '.$order['dir']);
        } else {
            $listing->orderBy($order['sort'] === 'matched' ? 'bank_reconciliations.confirmed_at' : 'payments.paid_at', $order['dir']);
        }

        return Inertia::render('BankReconciliation', [
            'shop' => $this->shop($workspace), 'matched' => $matched,
            'pendingUrl' => route('bank-reconciliation.index'), 'matchedUrl' => route('bank-reconciliation.index', ['matched' => '1']),
            'query' => ['q' => $term, ...$order],
            'records' => $listing->orderByDesc('payments.id')->paginate(25)->appends([...($matched ? ['matched' => '1'] : []), ...ListQuery::carried($request, $term, $order)])
                ->through(fn (object $payment): array => $this->transfer($payment)),
        ]);
    }

    public function review(Request $request, int $payment): Response
    {
        $workspace = $this->workspace($request);
        $transfer = BankReconciliation::listing($workspace)->where('payments.id', $payment)->firstOrFail();

        return Inertia::render('BankReconciliationReview', [
            'shop' => $this->shop($workspace), 'transfer' => $this->transfer($transfer), 'today' => Cashbook::today(),
            'backUrl' => route('bank-reconciliation.index', $transfer->statement_date === null ? [] : ['matched' => '1']),
            'confirmUrl' => $transfer->statement_date === null ? route('bank-reconciliation.confirm', $payment) : null,
        ]);
    }

    public function confirm(ConfirmBankReconciliationRequest $request, int $payment): RedirectResponse
    {
        try {
            BankReconciliation::confirm($request->attributes->get('salesWorkspace'), $request->user(), $payment, $request->validated());
        } catch (ValidationException $error) {
            return to_route('bank-reconciliation.review', $payment)->withErrors($error->errors());
        }

        return to_route('bank-reconciliation.index', ['matched' => '1'])->with('status', __('bank_reconciliation.matched'));
    }

    private function workspace(Request $request): object
    {
        $workspace = $request->attributes->get('salesWorkspace');
        abort_unless(ShopExpenses::canManage($request->user(), $workspace->tenant_id), 403);

        return $workspace;
    }

    private function shop(object $workspace): array
    {
        return ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en, 'branch_bn' => $workspace->branch_bn, 'branch_en' => $workspace->branch_en];
    }

    private function transfer(object $payment): array
    {
        return [
            'number' => InvoicePayments::number($payment->id, $payment->direction), 'direction' => $payment->direction,
            'amount' => Money::decimal((string) $payment->amount), 'reference' => $payment->external_ref,
            'paidAt' => Carbon::parse($payment->paid_at, 'UTC')->toIso8601String(), 'statementDate' => $payment->statement_date,
            'invoiceNumber' => $payment->invoice_no, 'invoiceUrl' => route('invoices.show', $payment->invoice_id),
            'reviewUrl' => route('bank-reconciliation.review', $payment->id),
        ];
    }
}
