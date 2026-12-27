<?php

namespace App\Http\Requests;

use App\Money;
use App\PlanCatalog;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class PublishPlanRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->user()?->canManagePlans() ?? false;
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('code'))) {
            $this->merge(['code' => Str::lower(trim($this->input('code')))]);
        }
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'code' => ['bail', 'required', 'string', 'max:32', 'regex:/\A[a-z0-9]+(?:-[a-z0-9]+)*\z/', Rule::unique('plans')],
            'name_bn' => ['required', 'string', 'max:100'],
            'name_en' => ['required', 'string', 'max:100'],
            'price' => ['required', 'string', Money::INPUT_RULE],
            'term_days' => ['required', 'integer', 'min:1', 'max:3650'],
            'trial_days' => ['required', 'integer', 'min:0', 'max:3650'],
            'branch_limit' => ['required', 'integer', 'min:1', 'max:2147483647'],
            'staff_limit' => ['required', 'integer', 'min:1', 'max:2147483647'],
            'storage_mb' => ['required', 'integer', 'min:0', 'max:2147483647'],
            'modules' => ['required', 'array', 'list', 'min:1', 'max:35'],
            'modules.*' => ['required', 'string', 'distinct', Rule::in(PlanCatalog::AVAILABLE)],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['modules.*.in' => __('This feature is not built yet, so it cannot be put in a plan.')];
    }
}
