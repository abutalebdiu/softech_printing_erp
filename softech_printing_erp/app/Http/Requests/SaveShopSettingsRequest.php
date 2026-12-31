<?php

namespace App\Http\Requests;

use App\ShopManagementAccess;
use App\ShopSettings;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class SaveShopSettingsRequest extends FormRequest
{
    /**
     * Only the owner of the shop can change its profile, branding, hours and dashboard.
     */
    public function authorize(): bool
    {
        ShopManagementAccess::authorize($this, ownerOnly: true);

        return true;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        $rules = [
            'name_bn' => ['required', 'string', 'max:160'],
            'name_en' => ['nullable', 'string', 'max:160'],
            'business_type' => ['required', Rule::in(ShopSettings::businessTypes())],
            'phone' => ['nullable', 'string', 'max:20', 'regex:/\A\+?[0-9][0-9 ()-]{4,19}\z/'],
            'email' => ['nullable', 'string', 'email:rfc', 'max:120'],
            'address_bn' => ['nullable', 'string', 'max:500'],
            'address_en' => ['nullable', 'string', 'max:500'],
            'color' => ['required', Rule::in(ShopSettings::COLORS)],
            'cards' => ['required', 'array', 'min:1', 'max:'.count(ShopSettings::CARDS)],
            'cards.*' => ['required', 'string', 'distinct', Rule::in(ShopSettings::CARDS)],
            'show_hours' => ['required', 'boolean'],
            'day_summary' => ['sometimes', 'boolean'],
            'hours' => ['exclude_if:show_hours,false', 'required', 'array:'.implode(',', ShopSettings::DAYS)],
        ];

        foreach (ShopSettings::DAYS as $day) {
            $rules["hours.$day"] = ['exclude_if:show_hours,false', 'required', 'array:closed,open,close'];
            $rules["hours.$day.closed"] = ['exclude_if:show_hours,false', 'required', 'boolean'];
            $rules["hours.$day.open"] = ['exclude_if:show_hours,false', "exclude_if:hours.$day.closed,true", 'required', 'date_format:H:i'];
            $rules["hours.$day.close"] = ['exclude_if:show_hours,false', "exclude_if:hours.$day.closed,true", 'required', 'date_format:H:i', "after:hours.$day.open"];
        }

        return $rules;
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return __('shop_management.settings_fields');
    }
}
