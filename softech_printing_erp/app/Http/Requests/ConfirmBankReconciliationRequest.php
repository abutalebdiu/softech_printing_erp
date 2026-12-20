<?php

namespace App\Http\Requests;

use App\Cashbook;
use App\InvoicePayments;
use App\Money;
use App\ShopExpenses;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;

class ConfirmBankReconciliationRequest extends FormRequest
{
    public function authorize(): bool
    {
        $workspace = $this->attributes->get('salesWorkspace');

        return $workspace !== null && ShopExpenses::canManage($this->user(), $workspace->tenant_id);
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('amount'))) {
            $this->merge(['amount' => Money::normalizeInput($this->input('amount'))]);
        }
        if (is_string($this->input('reference'))) {
            $this->merge(['reference' => Str::upper(trim($this->input('reference')))]);
        }
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return [
            'amount' => ['required', 'string', Money::INPUT_RULE],
            'reference' => ['required', 'string', 'max:120', InvoicePayments::REFERENCE_RULE],
            'direction' => ['required', 'in:receipt,refund'],
            'statement_date' => ['required', 'date_format:Y-m-d', 'after_or_equal:1000-01-01', 'before_or_equal:'.Cashbook::today()],
        ];
    }

    public function attributes(): array
    {
        return __('bank_reconciliation.fields');
    }

    protected function getRedirectUrl(): string
    {
        return route('bank-reconciliation.review', $this->route('payment'));
    }
}
