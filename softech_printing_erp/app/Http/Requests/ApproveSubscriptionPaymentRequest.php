<?php

namespace App\Http\Requests;

use App\Money;
use Illuminate\Foundation\Http\FormRequest;

class ApproveSubscriptionPaymentRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->user()?->canReviewBilling() ?? false;
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('confirmed_amount'))) {
            $this->merge([
                'confirmed_amount' => str_replace(mb_str_split('০১২৩৪৫৬৭৮৯'), str_split('0123456789'), $this->input('confirmed_amount')),
            ]);
        }
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, list<string>>
     */
    public function rules(): array
    {
        return [
            'confirmed_amount' => ['required', 'string', Money::INPUT_RULE],
            'verified' => ['accepted'],
        ];
    }

    public function attributes(): array
    {
        return __('billing.fields');
    }
}
