<?php

namespace App\Http\Requests;

use App\ShopManagementAccess;
use Illuminate\Foundation\Http\FormRequest;

class UploadShopLogoRequest extends FormRequest
{
    public function authorize(): bool
    {
        ShopManagementAccess::authorize($this, ownerOnly: true);

        return true;
    }

    /**
     * Pictures only. SVG is left out because it can carry scripts.
     *
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            'logo' => ['required', 'file', 'mimetypes:image/jpeg,image/png,image/webp', 'max:2048', 'dimensions:max_width=4000,max_height=4000'],
        ];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return ['logo' => __('shop_management.logo')];
    }
}
