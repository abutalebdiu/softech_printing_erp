<?php

namespace App\Http\Requests;

use App\CustomerProfiles;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

class SaveCustomerProfileRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->attributes->has('customerWorkspace');
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('phone'))) {
            $this->merge(['phone' => CustomerProfiles::normalizePhone($this->input('phone'))]);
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
            'name' => ['required', 'string', 'max:160'],
            'phone' => ['nullable', 'string', 'regex:'.CustomerProfiles::PHONE_PATTERN],
            'email' => ['nullable', 'email:rfc', 'max:191'],
            'address' => ['nullable', 'string', 'max:500'],
            'revision' => [$this->route('customer') === null ? 'nullable' : 'required', 'string', 'size:64'],
            'confirm_duplicate' => ['nullable', 'boolean'],
        ];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return __('customers.fields');
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['phone.regex' => __('customers.phone_format')];
    }

    /** @return array{name: string, phone: ?string, email: ?string, address: ?string} */
    public function profile(): array
    {
        $input = $this->validated();

        return ['name' => $input['name'], 'phone' => $input['phone'] ?? null, 'email' => $input['email'] ?? null, 'address' => $input['address'] ?? null];
    }
}
