<?php

namespace App\Http\Requests;

use App\Cashbook;
use App\Money;
use App\Payroll;
use App\ShopExpenses;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** A month's salary for a worker. */
class PaySalaryRequest extends FormRequest
{
    private const AMOUNTS = ['gross', 'bonus', 'deduction', 'advance_adjusted'];

    public function authorize(): bool
    {
        $workspace = $this->attributes->get('salesWorkspace');

        return $workspace !== null && ShopExpenses::canManage($this->user(), $workspace->tenant_id);
    }

    protected function prepareForValidation(): void
    {
        foreach (self::AMOUNTS as $field) {
            if (is_string($this->input($field))) {
                $this->merge([$field => Money::normalizeInput($this->input($field))]);
            }
        }
        if (is_string($this->input('idempotency_key'))) {
            $this->merge(['idempotency_key' => Str::lower($this->input('idempotency_key'))]);
        }
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        return [
            'month' => ['required', 'string', Rule::in(Payroll::months())],
            'gross' => ['required', 'string', Money::INPUT_RULE],
            'bonus' => ['nullable', 'string', Money::INPUT_RULE],
            'deduction' => ['nullable', 'string', Money::INPUT_RULE],
            'advance_adjusted' => ['nullable', 'string', Money::INPUT_RULE],
            'date' => ['required', 'date_format:Y-m-d', 'after_or_equal:2000-01-01', 'before_or_equal:'.Cashbook::today()],
            'method' => ['required', 'string', Rule::in(ShopExpenses::METHODS)],
            'note' => ['nullable', 'string', 'max:255'],
            'confirm_drawer' => ['sometimes', 'boolean'],
            'idempotency_key' => ['required', 'uuid'],
        ];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return __('payroll.fields');
    }

    protected function getRedirectUrl(): string
    {
        return route('payroll.employees.show', $this->route('employee'));
    }
}
