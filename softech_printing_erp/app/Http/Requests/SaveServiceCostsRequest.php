<?php

namespace App\Http\Requests;

use App\Money;
use App\WorkspaceAccess;
use Illuminate\Foundation\Http\FormRequest;

/** What one unit of each service costs to make, by service; an empty one takes the cost away. */
class SaveServiceCostsRequest extends FormRequest
{
    public function authorize(): bool
    {
        $workspace = $this->attributes->get('salesWorkspace');

        return $workspace !== null && WorkspaceAccess::ownedShops($this->user())->where('tenants.id', $workspace->tenant_id)->exists();
    }

    protected function prepareForValidation(): void
    {
        if (is_array($this->input('costs'))) {
            $this->merge(['costs' => array_map(
                fn (mixed $cost): mixed => is_string($cost) ? Money::normalizeInput($cost) : $cost, $this->input('costs'),
            )]);
        }
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        return [
            'costs' => ['required', 'array', 'max:1000'],
            'costs.*' => ['nullable', 'string', Money::INPUT_RULE],
        ];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return ['costs.*' => __('catalog.fields.unit_cost')];
    }

    protected function getRedirectUrl(): string
    {
        return route('reports.service-profit', $this->query());
    }
}
