<?php

namespace App\Http\Requests;

use App\PurchaseInventory;
use App\ShopExpenses;
use App\StockMovements;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class RecordStockMovementRequest extends FormRequest
{
    public function authorize(): bool
    {
        $workspace = $this->attributes->get('salesWorkspace');

        return $workspace !== null && ShopExpenses::canManage($this->user(), $workspace->tenant_id);
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('quantity'))) {
            $this->merge(['quantity' => PurchaseInventory::digits($this->input('quantity'))]);
        }
        if (is_string($this->input('submission'))) {
            $this->merge(['submission' => Str::lower($this->input('submission'))]);
        }
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        return [
            'branch_id' => ['required', 'integer', 'min:1'],
            'action' => ['required', 'in:issue,count'],
            'unit' => ['required', 'string', Rule::in(PurchaseInventory::UNITS)],
            'quantity' => ['required', 'string', StockMovements::QUANTITY_RULE],
            'reason' => ['nullable', 'string', 'max:255'],
            'submission' => ['required', 'uuid'],
            'revision' => ['required', 'string', 'regex:/\A(?:0|[1-9][0-9]{0,19})\z/'],
        ];
    }

    public function attributes(): array
    {
        return __('stock_movements.fields');
    }

    protected function getRedirectUrl(): string
    {
        return route('inventory.stock.show', $this->route('product'));
    }
}
