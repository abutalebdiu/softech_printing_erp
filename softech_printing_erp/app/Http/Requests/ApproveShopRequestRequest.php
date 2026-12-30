<?php

namespace App\Http\Requests;

use App\Money;
use App\VoterSlips;
use Illuminate\Foundation\Http\FormRequest;

/** The platform owner approves what a shop asked for. With the voter slip work, they say for how many days. */
class ApproveShopRequestRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->isSuperAdmin() ?? false;
    }

    protected function prepareForValidation(): void
    {
        foreach (['confirmed_amount', 'days'] as $field) {
            if (is_string($this->input($field))) {
                $this->merge([$field => Money::normalizeInput($this->input($field))]);
            }
        }
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        $voter = $this->boolean('include_voter');

        return [
            'confirmed_amount' => ['nullable', 'string', Money::INPUT_RULE],
            'verified' => ['sometimes', 'boolean'],
            'include_voter' => ['sometimes', 'boolean'],
            ...($voter ? ['days' => ['required', 'integer', 'min:1', 'max:'.VoterSlips::RETENTION_LIMIT]] : []),
        ];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return __('requests.fields');
    }
}
