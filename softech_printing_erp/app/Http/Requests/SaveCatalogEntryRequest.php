<?php

namespace App\Http\Requests;

use App\CatalogEntity;
use App\Money;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;

class SaveCatalogEntryRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->attributes->has('catalogWorkspace');
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('code'))) {
            $this->merge(['code' => Str::lower(trim($this->input('code')))]);
        }
        foreach (['base_price', 'unit_cost', 'sort_order'] as $field) {
            if (is_string($this->input($field))) {
                $this->merge([$field => str_replace(mb_str_split('০১২৩৪৫৬৭৮৯'), str_split('0123456789'), $this->input($field))]);
            }
        }
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        $entity = $this->attributes->get('catalogEntity');

        return [
            // Left empty, a code is made for the entry (CatalogEntries).
            'code' => ['bail', 'nullable', 'string', 'max:32', 'regex:/\A[a-z0-9]+(?:[-_][a-z0-9]+)*\z/'],
            ...$entity->rules(),
        ];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return __('catalog.fields');
    }

    /** @return array<string, string|int|bool|null> */
    public function entry(): array
    {
        $entity = $this->attributes->get('catalogEntity');
        $input = $this->validated();
        $common = [
            'code' => $input['code'] ?? null,
            'name_bn' => $input['name_bn'],
            'name_en' => $input['name_en'] ?? null,
            'active' => (bool) $input['active'],
        ];

        return $entity === CatalogEntity::Category
            ? [...$common, 'sort_order' => (int) $input['sort_order']]
            : [
                ...$common,
                'category_id' => (int) $input['category_id'],
                'unit' => $input['unit'],
                'base_price' => Money::decimal($input['base_price']),
                // Left out, the saved cost stays; sent empty, it is taken away.
                ...(array_key_exists('unit_cost', $input)
                    ? ['unit_cost' => $input['unit_cost'] === null ? null : Money::decimal($input['unit_cost'])] : []),
                'is_public' => (bool) $input['is_public'],
            ];
    }
}
