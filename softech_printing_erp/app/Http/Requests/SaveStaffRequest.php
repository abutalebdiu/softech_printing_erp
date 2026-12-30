<?php

namespace App\Http\Requests;

use App\ShopManagementAccess;
use App\TenantRoles;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class SaveStaffRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        ShopManagementAccess::authorize($this, ownerOnly: true);

        return true;
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('email'))) {
            $this->merge(['email' => Str::lower($this->input('email'))]);
        }
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, array<mixed>>
     */
    public function rules(): array
    {
        return [
            // Needed only for a person who has no account yet, which is checked when saving.
            'name' => $this->route('membership') === null ? ['nullable', 'string', 'max:120'] : ['exclude'],
            'email' => $this->route('membership') === null ? ['required', 'email:rfc', 'max:191'] : ['exclude'],
            'role' => ['required', Rule::in(TenantRoles::STAFF)],
            'scope' => ['required', Rule::in(['all', 'branch'])],
            'branch_id' => ['required_if:scope,branch', 'prohibited_if:scope,all', 'nullable', 'integer', 'min:1'],
        ];
    }

    public function attributes(): array
    {
        return __('shop_management.fields');
    }
}
