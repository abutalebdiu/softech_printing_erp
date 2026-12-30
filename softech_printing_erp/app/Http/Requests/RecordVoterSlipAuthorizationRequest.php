<?php

namespace App\Http\Requests;

use App\Money;
use App\VoterSlips;
use Illuminate\Foundation\Http\FormRequest;

/** A platform reviewer switches the voter slip work on for one shop, for a number of days. */
class RecordVoterSlipAuthorizationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->canReviewShops() ?? false;
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('days'))) {
            $this->merge(['days' => Money::normalizeInput($this->input('days'))]);
        }
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return ['days' => ['required', 'integer', 'min:1', 'max:'.VoterSlips::RETENTION_LIMIT]];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return __('requests.fields');
    }
}
