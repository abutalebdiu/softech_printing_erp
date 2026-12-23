<?php

namespace App\Http\Requests;

use App\Coupons;
use App\Money;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class SaveCouponRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->canManagePlans() ?? false;
    }

    private function creating(): bool
    {
        return $this->route('coupon') === null;
    }

    protected function prepareForValidation(): void
    {
        if ($this->creating()) {
            $this->merge([
                'code' => Coupons::normalize($this->input('code')),
                'value' => is_string($this->input('value')) ? Money::normalizeInput($this->input('value')) : $this->input('value'),
            ]);
        }
        if (is_string($this->input('max_uses'))) {
            $uses = Money::normalizeInput($this->input('max_uses'));
            $this->merge(['max_uses' => $uses === '' ? null : $uses]);
        }
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        $create = fn (array $rules): array => $this->creating() ? $rules : ['exclude'];

        return [
            'code' => $create(['required', 'string', 'regex:'.Coupons::CODE_PATTERN]),
            'discount_type' => $create(['required', 'string', 'in:'.implode(',', Coupons::TYPES)]),
            'value' => $create(['required', 'string', Money::INPUT_RULE]),
            'starts_on' => $create(['required', 'date_format:Y-m-d']),
            'ends_on' => ['required', 'date_format:Y-m-d', ...($this->creating() ? ['after_or_equal:starts_on', 'after_or_equal:'.Coupons::today()] : [])],
            'max_uses' => ['nullable', 'integer', 'min:1', 'max:1000000'],
            'active' => ['required', 'boolean'],
        ];
    }

    /** @return list<callable> */
    public function after(): array
    {
        return [function (Validator $validator): void {
            if (! $this->creating() || $validator->errors()->has('value') || $validator->errors()->has('discount_type')) {
                return;
            }
            $value = Money::minor((string) $this->input('value'));
            if ($value < 1 || ($this->input('discount_type') === 'percent' && $value > Coupons::MAX_PERCENT)) {
                $validator->errors()->add('value', __($this->input('discount_type') === 'percent' ? 'coupons.percent_range' : 'coupons.fixed_range'));
            }
        }];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return __('coupons.fields');
    }
}
