<?php

namespace App\Http\Requests;

use App\InvoicePayments;
use App\Money;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class ReceiveInvoicePaymentRequest extends FormRequest
{
    protected const REFERENCE_RULES = ['nullable', 'string', 'max:120', InvoicePayments::REFERENCE_RULE];

    public function authorize(): bool
    {
        return $this->attributes->has('salesWorkspace');
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('amount'))) {
            $this->merge(['amount' => Money::normalizeInput($this->input('amount'))]);
        }
        if (is_string($this->input('reference'))) {
            $this->merge(['reference' => Str::upper(trim($this->input('reference')))]);
        }
        if (is_string($this->input('idempotency_key'))) {
            $this->merge(['idempotency_key' => Str::lower($this->input('idempotency_key'))]);
        }
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        return [
            'amount' => ['required', 'string', Money::INPUT_RULE],
            'method' => ['required', 'string', Rule::in(InvoicePayments::METHODS)],
            'reference' => [...self::REFERENCE_RULES, 'required_unless:method,cash', 'prohibited_if:method,cash'],
            'idempotency_key' => ['required', 'uuid'],
        ];
    }

    public function attributes(): array
    {
        return __('invoice_payments.fields');
    }

    protected function getRedirectUrl(): string
    {
        return route('invoices.show', $this->route('invoice'));
    }
}
