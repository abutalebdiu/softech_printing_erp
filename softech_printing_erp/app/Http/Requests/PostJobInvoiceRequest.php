<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;

/** Billing a job (`invoices.post`), with the money that comes with the bill, if any. */
class PostJobInvoiceRequest extends FormRequest
{
    use TakesBillMoney;

    public function authorize(): bool
    {
        return $this->attributes->has('salesWorkspace');
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('submission'))) {
            $this->merge(['submission' => Str::lower($this->input('submission'))]);
        }
        $this->normalizeBillMoney();
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        return [...$this->billMoneyRules(), 'expected_total' => ['nullable', 'string'], 'submission' => ['required_with:received', 'nullable', 'uuid']];
    }

    public function attributes(): array
    {
        return __('invoice_payments.fields');
    }

    protected function getRedirectUrl(): string
    {
        return route('invoices.preview', $this->route('job'));
    }
}
