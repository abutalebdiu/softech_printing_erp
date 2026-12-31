<?php

namespace App\Http\Requests;

use App\Cashbook;
use App\Money;
use App\ShopExpenses;
use Illuminate\Foundation\Http\FormRequest;

/** A worker's name and monthly salary. Only the people who may record an expense see or change them. */
class SaveEmployeeRequest extends FormRequest
{
    public function authorize(): bool
    {
        $workspace = $this->attributes->get('salesWorkspace');

        return $workspace !== null && ShopExpenses::canManage($this->user(), $workspace->tenant_id);
    }

    protected function prepareForValidation(): void
    {
        foreach (['monthly_salary', 'phone'] as $field) {
            if (is_string($this->input($field))) {
                $this->merge([$field => Money::normalizeInput($this->input($field))]);
            }
        }
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:20'],
            'designation' => ['nullable', 'string', 'max:80'],
            'monthly_salary' => ['required', 'string', Money::INPUT_RULE],
            'joined_on' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:1900-01-01', 'before_or_equal:'.Cashbook::today()],
        ];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return __('payroll.fields');
    }

    protected function getRedirectUrl(): string
    {
        $employee = $this->route('employee');

        return $employee === null ? route('payroll.employees.create') : route('payroll.employees.edit', $employee);
    }
}
