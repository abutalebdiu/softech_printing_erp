<?php

namespace App\Http\Requests;

use App\Cashbook;
use App\Money;
use App\PurchaseInventory;
use App\ShopExpenses;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class ReceivePurchaseRequest extends FormRequest
{
    public function authorize(): bool
    {
        $workspace = $this->attributes->get('salesWorkspace');

        return $workspace !== null && ShopExpenses::canManage($this->user(), $workspace->tenant_id);
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('receiving_key'))) {
            $this->merge(['receiving_key' => Str::lower($this->input('receiving_key'))]);
        }
        $items = $this->input('items');
        if (is_array($items)) {
            $this->merge(['items' => array_map(function (mixed $item): mixed {
                if (is_array($item)) {
                    foreach (['quantity', 'unit_cost'] as $field) {
                        if (is_string($item[$field] ?? null)) {
                            $item[$field] = PurchaseInventory::digits($item[$field]);
                        }
                    }
                }

                return $item;
            }, $items)]);
        }
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        return [
            'branch_id' => ['required', 'integer', 'min:1'],
            'supplier_id' => ['required', 'integer', 'min:1'],
            'received_on' => ['required', 'date_format:Y-m-d', 'after_or_equal:1000-01-01', 'before_or_equal:'.Cashbook::today()],
            'reference' => ['nullable', 'string', 'max:120'],
            'receiving_key' => ['required', 'uuid'],
            'items' => ['required', 'array', 'list', 'min:1', 'max:20'],
            'items.*' => ['required', 'array:product_id,quantity,unit_cost,unit'],
            'items.*.product_id' => ['required', 'integer', 'min:1', 'distinct'],
            'items.*.quantity' => ['required', 'string', PurchaseInventory::QUANTITY_RULE],
            'items.*.unit_cost' => ['required', 'string', Money::INPUT_RULE],
            'items.*.unit' => ['required', 'string', Rule::in(PurchaseInventory::UNITS)],
        ];
    }

    public function attributes(): array
    {
        return __('purchase_inventory.fields');
    }

    protected function getRedirectUrl(): string
    {
        return route('inventory.purchases.create');
    }
}
