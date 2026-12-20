<?php

namespace App\Http\Requests;

use App\ShopManagementAccess;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;

class SaveBranchRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $workspace = ShopManagementAccess::authorize($this, ownerOnly: $this->route('branch') === null);
        if ($this->route('branch') !== null) {
            ShopManagementAccess::branches($this->user(), $workspace)->whereNull('archived_at')->where('id', $this->route('branch'))->firstOrFail();
        }

        return ShopManagementAccess::canEditBranch($this->user(), $workspace);
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('code'))) {
            $this->merge(['code' => Str::upper($this->input('code'))]);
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
            'code' => $this->route('branch') === null
                ? ['required', 'string', 'max:24', 'regex:/\A[A-Z0-9]+(?:[-_][A-Z0-9]+)*\z/'] : ['exclude'],
            'name_bn' => ['required', 'string', 'max:120'],
            'name_en' => ['nullable', 'string', 'max:120'],
            'address' => ['nullable', 'string', 'max:1000'],
            'phone' => ['nullable', 'string', 'max:20', 'regex:/\A\+?[0-9][0-9 ()-]{4,19}\z/'],
        ];
    }

    public function attributes(): array
    {
        return __('shop_management.fields');
    }
}
