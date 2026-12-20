<?php

namespace App;

use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class BankReconciliation
{
    private static function transfers(object $workspace): Builder
    {
        return InvoicePayments::transactions($workspace)->where('payments.method', 'bank')->where('payments.provider', 'bank')
            ->whereNotNull('payments.external_ref')->whereNotNull('payments.paid_at');
    }

    public static function listing(object $workspace): Builder
    {
        return self::transfers($workspace)
            ->join('invoices', function (JoinClause $join): void {
                $join->on('invoices.tenant_id', '=', 'payments.tenant_id')->on('invoices.branch_id', '=', 'payments.branch_id')
                    ->on('invoices.id', '=', 'payments.invoice_id');
            })->leftJoin('bank_reconciliations', function (JoinClause $join): void {
                $join->on('bank_reconciliations.tenant_id', '=', 'payments.tenant_id')->on('bank_reconciliations.payment_id', '=', 'payments.id');
            })->select(['payments.id', 'payments.invoice_id', 'payments.direction', 'payments.amount', 'payments.paid_at',
                'payments.external_ref', 'invoices.invoice_no', 'bank_reconciliations.statement_date', 'bank_reconciliations.confirmed_at']);
    }

    /** @param array{reference: string, amount: string, direction: string, statement_date: string} $statement */
    public static function confirm(object $workspace, User $actor, int $paymentId, array $statement): void
    {
        DB::transaction(function () use ($workspace, $actor, $paymentId, $statement): void {
            SalesInvoices::lockWorkspace($workspace, $actor);
            abort_unless(ShopExpenses::canManage($actor, $workspace->tenant_id), 403);
            $payment = self::transfers($workspace)->where('payments.id', $paymentId)->lockForUpdate()->firstOrFail();
            $errors = [];
            if ($statement['reference'] !== $payment->external_ref) {
                $errors['reference'] = __('bank_reconciliation.reference_mismatch');
            }
            if (Money::decimal($statement['amount']) !== Money::decimal((string) $payment->amount)) {
                $errors['amount'] = __('bank_reconciliation.amount_mismatch');
            }
            if ($statement['direction'] !== $payment->direction) {
                $errors['direction'] = __('bank_reconciliation.direction_mismatch');
            }
            if ($errors !== []) {
                throw ValidationException::withMessages($errors);
            }

            $reconciled = DB::table('bank_reconciliations')->where('tenant_id', $workspace->tenant_id)
                ->where('payment_id', $paymentId)->first();
            if ($reconciled !== null) {
                if ($reconciled->statement_date !== $statement['statement_date']) {
                    throw ValidationException::withMessages(['statement_date' => __('bank_reconciliation.already_confirmed')]);
                }

                return;
            }

            DB::table('bank_reconciliations')->insert([
                'tenant_id' => $workspace->tenant_id, 'payment_id' => $paymentId, 'statement_date' => $statement['statement_date'],
                'confirmed_by' => $actor->getKey(), 'confirmed_at' => now(),
            ]);
            AuditLog::append('payment.bank_reconciled', 'payment', $paymentId, $workspace->tenant_id, $actor->getKey(), [
                'branch_id' => $workspace->branch_id, 'invoice_id' => $payment->invoice_id, 'statement_date' => $statement['statement_date'],
            ]);
        }, 3);
    }
}
