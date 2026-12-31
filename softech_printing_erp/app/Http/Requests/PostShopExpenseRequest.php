<?php

namespace App\Http\Requests;

use App\Cashbook;
use App\Money;
use App\ShopExpenses;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class PostShopExpenseRequest extends FormRequest
{
    public function authorize(): bool
    {
        $workspace = $this->attributes->get('salesWorkspace');

        return $workspace !== null && ShopExpenses::canManage($this->user(), $workspace->tenant_id);
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('amount'))) {
            $this->merge(['amount' => str_replace(mb_str_split('০১২৩৪৫৬৭৮৯'), str_split('0123456789'), trim($this->input('amount')))]);
        }
        if (is_string($this->input('idempotency_key'))) {
            $this->merge(['idempotency_key' => Str::lower($this->input('idempotency_key'))]);
        }
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        return [
            'branch_id' => ['required', 'integer', 'min:1'],
            'category' => ['required', 'string', Rule::in(array_keys(ShopExpenses::categories()))],
            'description' => ['required', 'string', 'max:255'],
            'expense_date' => ['required', 'date_format:Y-m-d', 'after_or_equal:1000-01-01', 'before_or_equal:'.Cashbook::today()],
            'amount' => ['required', 'string', Money::INPUT_RULE],
            'method' => ['required', 'string', Rule::in(ShopExpenses::METHODS)],
            'confirm_drawer' => ['sometimes', 'boolean'],
            'idempotency_key' => ['required', 'uuid'],
        ];
    }

    public function attributes(): array
    {
        return __('shop_expenses.fields');
    }

    protected function getRedirectUrl(): string
    {
        return route('expenses.create');
    }
}
