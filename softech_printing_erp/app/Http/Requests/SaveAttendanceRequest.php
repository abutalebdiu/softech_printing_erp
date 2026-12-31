<?php

namespace App\Http\Requests;

use App\Cashbook;
use App\Payroll;
use App\ShopExpenses;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** One day's attendance: a state for each worker, or none. */
class SaveAttendanceRequest extends FormRequest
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
            'date' => ['required', 'date_format:Y-m-d', 'after_or_equal:2000-01-01', 'before_or_equal:'.Cashbook::today()],
            'marks' => ['present', 'array', 'max:500'],
            'marks.*' => ['nullable', 'string', Rule::in(Payroll::STATES)],
        ];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return __('payroll.fields');
    }

    protected function getRedirectUrl(): string
    {
        return route('payroll.attendance');
    }
}
