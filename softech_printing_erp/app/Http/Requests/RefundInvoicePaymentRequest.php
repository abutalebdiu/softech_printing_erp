<?php

namespace App\Http\Requests;

use App\Money;
use App\ShopExpenses;

class RefundInvoicePaymentRequest extends ReceiveInvoicePaymentRequest
{
    public function authorize(): bool
    {
        $workspace = $this->attributes->get('salesWorkspace');

        return $workspace !== null && ShopExpenses::canManage($this->user(), $workspace->tenant_id);
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        return [
            'amount' => ['required', 'string', Money::INPUT_RULE],
            'reference' => self::REFERENCE_RULES,
            'idempotency_key' => ['required', 'uuid'],
        ];
    }

    public function attributes(): array
    {
        return __('invoice_payments.refund_fields');
    }

    protected function getRedirectUrl(): string
    {
        return route('invoices.refund.form', [$this->route('invoice'), $this->route('receipt')]);
    }
}
