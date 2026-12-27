<?php

namespace App\Http\Requests;

use App\ShopExpenses;
use Illuminate\Foundation\Http\FormRequest;

/** The reason for voiding an invoice or reversing an expense. Only the people who may give money back may do either. */
class ReversalReasonRequest extends FormRequest
{
    public function authorize(): bool
    {
        $workspace = $this->attributes->get('salesWorkspace');

        return $workspace !== null && ShopExpenses::canManage($this->user(), $workspace->tenant_id);
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return ['reason' => ['required', 'string', 'max:255']];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return ['reason' => __('sales_invoices.void_reason')];
    }

    protected function getRedirectUrl(): string
    {
        return $this->routeIs('invoices.void.post')
            ? route('invoices.void.form', $this->route('invoice'))
            : route('expenses.reverse.form', $this->route('expense'));
    }
}
