<?php

namespace App\Http\Requests;

use App\ShopApplication;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

class RegisterShopRequest extends FormRequest
{
    public const BUSINESS_TYPES = ShopApplication::BUSINESS_TYPES;

    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->user()?->status === 'active' && $this->user()->hasVerifiedEmail();
    }

    protected function prepareForValidation(): void
    {
        $this->merge(ShopApplication::normalize($this->all()));
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        // A signed-in person may register a shop without choosing a package and pick one later.
        return ShopApplication::rules($this->all(), planRequired: false);
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ShopApplication::messages();
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return ShopApplication::attributes();
    }
}
