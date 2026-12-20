<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class RegisterShopRequest extends FormRequest
{
    public const BUSINESS_TYPES = ['studio', 'computer_shop', 'photocopy_shop', 'printing_press'];

    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->user()?->status === 'active' && $this->user()->hasVerifiedEmail();
    }

    protected function prepareForValidation(): void
    {
        $slug = $this->input('slug');

        if (is_string($slug)) {
            $this->merge(['slug' => Str::lower(trim($slug))]);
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
            'name_bn' => ['required', 'string', 'max:160'],
            'name_en' => ['nullable', 'string', 'max:160'],
            'slug' => ['bail', 'required', 'string', 'max:100', 'regex:/\A[a-z0-9]+(?:-[a-z0-9]+)*\z/', Rule::unique('tenants', 'slug')],
            'business_type' => ['required', Rule::in(self::BUSINESS_TYPES)],
            'branch_name_bn' => ['required', 'string', 'max:120'],
            'branch_name_en' => ['nullable', 'string', 'max:120'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'slug.regex' => __('Use English letters, numbers, and single hyphens in the shop link.'),
            'slug.unique' => __('This shop link is already in use.'),
        ];
    }
}
