<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class ChangeShopStateRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->canReviewShops();
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return ['reason' => ['required', 'string', 'min:5', 'max:500']];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['reason.*' => __('shop_lifecycle.reason')];
    }
}
