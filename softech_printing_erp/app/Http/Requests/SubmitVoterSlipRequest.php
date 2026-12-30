<?php

namespace App\Http\Requests;

use App\ShopApplication;
use App\SubscriptionPayment;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Arr;

/** The owner of a shop says they paid the voter slip fee: by which wallet and from which number. */
class SubmitVoterSlipRequest extends FormRequest
{
    public function authorize(): bool
    {
        SubscriptionPayment::ownerWorkspace($this);

        return true;
    }

    protected function prepareForValidation(): void
    {
        $this->merge(ShopApplication::normalize($this->all()));
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        return Arr::only(ShopApplication::paymentRules(), ['wallet', 'sender_number', 'expected_amount']);
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return ShopApplication::attributes();
    }
}
