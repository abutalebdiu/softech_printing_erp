<?php

namespace App\Http\Requests;

use App\Coupons;
use App\Money;
use App\SubscriptionPayment;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class SubmitSubscriptionPaymentRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        SubscriptionPayment::ownerWorkspace($this);

        return true;
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('reference'))) {
            $this->merge(['reference' => Str::upper($this->input('reference'))]);
        }
        if (is_string($this->input('sender_number'))) {
            // Accepts Bangla digits, spaces, hyphens and the country code, and keeps the local form.
            $number = str_replace(mb_str_split('০১২৩৪৫৬৭৮৯'), str_split('0123456789'), $this->input('sender_number'));
            $this->merge(['sender_number' => preg_replace('/\A\+?88(?=01)/', '', str_replace([' ', '-'], '', $number))]);
        }
        if (is_string($this->input('coupon_code')) && Coupons::normalize($this->input('coupon_code')) === null) {
            $this->merge(['coupon_code' => null]);
        }
        if (is_string($this->input('idempotency_key'))) {
            $this->merge(['idempotency_key' => Str::lower($this->input('idempotency_key'))]);
        }
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            'plan_code' => ['required', 'string', 'max:32', 'regex:/\A[a-z0-9]+(?:-[a-z0-9]+)*\z/'],
            'reference' => ['required', 'string', 'max:120', 'regex:~\A[A-Z0-9][A-Z0-9._/-]*\z~'],
            'wallet' => ['required', 'string', Rule::in(SubscriptionPayment::WALLETS)],
            // A Rocket account is the mobile number with one more digit.
            'sender_number' => ['required', 'string', 'regex:/\A01[3-9][0-9]{8,9}\z/'],
            'expected_amount' => ['required', 'string', Money::INPUT_RULE],
            'idempotency_key' => ['required', 'uuid'],
            'coupon_code' => ['nullable', 'string', 'max:60'],
        ];
    }

    public function attributes(): array
    {
        return __('billing.fields');
    }
}
