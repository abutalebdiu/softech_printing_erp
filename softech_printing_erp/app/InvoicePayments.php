<?php

namespace App;

use App\Models\User;
use Brick\Math\BigDecimal;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class InvoicePayments
{
    public const METHODS = ['cash', 'bkash', 'nagad', 'bank'];

    public const REFERENCE_RULE = 'regex:~\A[A-Z0-9][A-Z0-9._/-]*\z~';

    public static function number(int $id, string $direction = 'receipt'): string
    {
        return ($direction === 'refund' ? 'RFD-' : 'RCT-').str_pad((string) $id, 8, '0', STR_PAD_LEFT);
    }

    public static function transactions(object $workspace): Builder
    {
        return DB::table('payments')->where('payments.tenant_id', $workspace->tenant_id)->where('payments.branch_id', $workspace->branch_id)
            ->where('payments.status', 'succeeded')->whereIn('payments.direction', ['receipt', 'refund']);
    }

    public static function withRefundTotals(Builder $transactions): Builder
    {
        return $transactions->select('payments.*')->selectSub(self::refundedMinor(), 'refunded_minor');
    }

    public static function refundableAmount(object $receipt): string
    {
        return (string) BigDecimal::of((string) $receipt->amount)
            ->minus(BigDecimal::of((string) $receipt->refunded_minor)->withPointMovedLeft(2))->toScale(2);
    }

    public static function originalReceipt(object $workspace, int $invoiceId, int $receiptId): Builder
    {
        return self::withRefundTotals(self::transactions($workspace))
            ->where('invoice_id', $invoiceId)->where('payments.id', $receiptId)->where('direction', 'receipt');
    }

    public static function addBalance(Builder $invoices, object $workspace, bool $onlyDue = false): Builder
    {
        $received = self::receivedMinor($workspace)->whereColumn('payments.invoice_id', 'invoices.id');
        if ($onlyDue) {
            $invoices->where('invoices.state', 'posted')->where(DB::raw(self::minorUnits('invoices.total')), '>', clone $received);
        }

        return $invoices->selectSub($received, 'received_minor');
    }

    /** @return array{received: string, due: string} */
    public static function balance(object $invoice): array
    {
        $received = BigDecimal::of((string) $invoice->received_minor)->withPointMovedLeft(2)->toScale(2);
        $due = BigDecimal::of((string) $invoice->total)->minus($received)->toScale(2);

        return ['received' => (string) $received, 'due' => (string) $due];
    }

    /**
     * @param  array{amount: string, method: string, reference?: ?string, idempotency_key: string}  $input
     * @param  bool  $printOrder  the invoice is the bill of a print order, whose money anyone in the shop may take
     */
    public static function receive(object $workspace, User $actor, int $invoiceId, array $input): int
    {
        $amount = Money::decimal($input['amount']);
        $method = $input['method'];
        $provider = $method === 'cash' ? null : $method;
        $reference = $input['reference'] ?? null;
        $submission = $input['idempotency_key'];

        try {
            return DB::transaction(function () use ($workspace, $actor, $invoiceId, $amount, $method, $provider, $reference, $submission): int {
                SalesInvoices::lockWorkspace($workspace, $actor, takingMoney: true);
                $invoice = SalesInvoices::query($workspace)->where('invoices.id', $invoiceId)->lockForUpdate()->firstOrFail();
                $recorded = DB::table('payments')->where('tenant_id', $workspace->tenant_id)->where('idempotency_key', $submission)->first();
                if ($recorded !== null) {
                    if ($recorded->direction !== 'receipt' || (int) $recorded->invoice_id !== $invoiceId || $recorded->method !== $method
                        || $recorded->external_ref !== $reference || Money::decimal((string) $recorded->amount) !== $amount) {
                        throw ValidationException::withMessages(['payment' => __('invoice_payments.changed_submission')]);
                    }

                    return (int) $recorded->id;
                }

                if ($invoice->state !== 'posted' || $invoice->currency !== 'BDT') {
                    throw ValidationException::withMessages(['payment' => __('invoice_payments.invoice_unavailable')]);
                }
                $invoice->received_minor = self::receivedMinor($workspace)->where('invoice_id', $invoiceId)->value('received_minor');
                $balance = self::balance($invoice);
                if ($amount === '0.00' || BigDecimal::of($amount)->isGreaterThan($balance['due'])) {
                    throw ValidationException::withMessages(['amount' => __('invoice_payments.amount_due')]);
                }

                $fields = [
                    'tenant_id' => $workspace->tenant_id, 'branch_id' => $workspace->branch_id, 'invoice_id' => $invoiceId,
                    'method' => $method, 'provider' => $provider, 'external_ref' => $reference, 'idempotency_key' => $submission,
                    'amount' => $amount, 'direction' => 'receipt', 'status' => 'succeeded', 'paid_at' => now(),
                ];
                $receipt = DB::table('payments')->insertGetId($fields);
                SalesLedger::recordReceipt($invoice, (object) ['id' => $receipt, ...$fields]);
                AuditLog::append('payment.received', 'payment', $receipt, $workspace->tenant_id, $actor->getKey(), [
                    'branch_id' => $workspace->branch_id, 'invoice_id' => $invoiceId, 'method' => $method,
                ]);

                return $receipt;
            }, 3);
        } catch (UniqueConstraintViolationException $error) {
            self::refuseUsedReference($workspace, $provider, $reference);

            throw $error;
        }
    }

    /** @param array{amount: string, reference?: ?string, idempotency_key: string} $input */
    public static function refund(object $workspace, User $actor, int $invoiceId, int $receiptId, array $input): int
    {
        $amount = Money::decimal($input['amount']);
        $reference = $input['reference'] ?? null;
        $submission = $input['idempotency_key'];

        try {
            return DB::transaction(function () use ($workspace, $actor, $invoiceId, $receiptId, $amount, $reference, $submission): int {
                SalesInvoices::lockWorkspace($workspace, $actor);
                abort_unless(ShopExpenses::canManage($actor, $workspace->tenant_id), 403);
                $invoice = SalesInvoices::query($workspace)->where('invoices.id', $invoiceId)->lockForUpdate()->firstOrFail();
                $receipt = self::originalReceipt($workspace, $invoiceId, $receiptId)->firstOrFail();
                $recorded = DB::table('payments')->where('tenant_id', $workspace->tenant_id)->where('idempotency_key', $submission)->first();
                if ($recorded !== null) {
                    if ($recorded->direction !== 'refund' || (int) $recorded->reversal_of_id !== $receiptId
                        || $recorded->external_ref !== $reference || Money::decimal((string) $recorded->amount) !== $amount) {
                        throw ValidationException::withMessages(['refund' => __('invoice_payments.changed_refund')]);
                    }

                    return (int) $recorded->id;
                }

                if ($invoice->state !== 'posted' || $invoice->currency !== 'BDT') {
                    throw ValidationException::withMessages(['refund' => __('invoice_payments.refund_unavailable')]);
                }
                if ($amount === '0.00' || BigDecimal::of($amount)->isGreaterThan(self::refundableAmount($receipt))) {
                    throw ValidationException::withMessages(['amount' => __('invoice_payments.refund_limit')]);
                }
                if (($receipt->method === 'cash') !== ($reference === null)) {
                    $message = $receipt->method === 'cash' ? 'cash_refund_reference' : 'digital_refund_reference';
                    throw ValidationException::withMessages(['reference' => __('invoice_payments.'.$message)]);
                }

                $fields = [
                    'tenant_id' => $workspace->tenant_id, 'branch_id' => $workspace->branch_id, 'invoice_id' => $invoiceId,
                    'method' => $receipt->method, 'provider' => $receipt->method === 'cash' ? null : $receipt->method,
                    'external_ref' => $reference, 'idempotency_key' => $submission, 'reversal_of_id' => $receiptId,
                    'amount' => $amount, 'direction' => 'refund', 'status' => 'succeeded', 'paid_at' => now(),
                ];
                $refund = DB::table('payments')->insertGetId($fields);
                SalesLedger::recordRefund($invoice, (object) ['id' => $refund, ...$fields]);
                AuditLog::append('payment.refunded', 'payment', $refund, $workspace->tenant_id, $actor->getKey(), [
                    'branch_id' => $workspace->branch_id, 'invoice_id' => $invoiceId, 'receipt_id' => $receiptId, 'method' => $receipt->method,
                ]);

                return $refund;
            }, 3);
        } catch (UniqueConstraintViolationException $error) {
            self::refuseUsedReference($workspace, self::originalReceipt($workspace, $invoiceId, $receiptId)->select('method')->value('method'), $reference);

            throw $error;
        }
    }

    /** A shop records a transaction reference once. The answer names the bill that already has it. */
    private static function refuseUsedReference(object $workspace, ?string $provider, ?string $reference): void
    {
        if ($provider === null || $reference === null) {
            return;
        }
        $invoice = DB::table('payments')->join('invoices', function (JoinClause $join): void {
            $join->on('invoices.id', '=', 'payments.invoice_id')->on('invoices.tenant_id', '=', 'payments.tenant_id');
        })->where('payments.tenant_id', $workspace->tenant_id)->where('payments.provider', $provider)->where('payments.external_ref', $reference)
            ->value('invoices.invoice_no');
        if ($invoice !== null) {
            throw ValidationException::withMessages(['reference' => __('invoice_payments.reference_used', ['invoice' => $invoice])]);
        }
    }

    private static function receivedMinor(object $workspace): Builder
    {
        $refunds = self::refundedMinor();

        // Subtract each receipt's refunds before summing so repeated refunds and collections stay within the invoice total.
        return self::transactions($workspace)->where('direction', 'receipt')
            ->selectRaw('COALESCE(SUM('.self::minorUnits('payments.amount').' - ('.$refunds->toSql().')), 0) AS received_minor', $refunds->getBindings());
    }

    private static function refundedMinor(): Builder
    {
        return DB::table('payments as refunds')->whereColumn('refunds.tenant_id', 'payments.tenant_id')
            ->whereColumn('refunds.branch_id', 'payments.branch_id')->whereColumn('refunds.invoice_id', 'payments.invoice_id')
            ->whereColumn('refunds.reversal_of_id', 'payments.id')->where('refunds.direction', 'refund')->where('refunds.status', 'succeeded')
            ->selectRaw('COALESCE(SUM('.self::minorUnits('refunds.amount').'), 0)');
    }

    public static function minorUnits(string $column): string
    {
        // Both database drivers store these amounts with two decimal places. Sum integers to keep SQLite exact.
        return "CAST(REPLACE($column, '.', '') AS DECIMAL(18, 0))";
    }
}
