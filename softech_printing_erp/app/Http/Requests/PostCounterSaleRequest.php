<?php

namespace App\Http\Requests;

use App\Money;
use App\ServiceFields;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;

class PostCounterSaleRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->attributes->has('salesWorkspace');
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('submission'))) {
            $this->merge(['submission' => Str::lower($this->input('submission'))]);
        }
        $items = $this->input('items');
        if (is_array($items)) {
            $this->merge(['items' => array_map(function (mixed $line): mixed {
                if (is_array($line) && is_string($line['quantity'] ?? null)) {
                    $line['quantity'] = str_replace(mb_str_split('০১২৩৪৫৬৭৮৯'), str_split('0123456789'), trim($line['quantity']));
                }

                return $line;
            }, $items)]);
        }
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return [
            'branch_id' => ['required', 'integer', 'min:1'],
            'submission' => ['required', 'uuid'],
            'customer_id' => ['nullable', 'integer', 'min:1'],
            'items' => ['required', 'array', 'list', 'min:1', 'max:20'],
            'items.*' => ['required', 'array:service_id,quantity,quoted_price,quoted_unit'],
            'items.*.service_id' => ['required', 'integer', 'min:1', 'distinct'],
            'items.*.quantity' => ['required', 'string', 'regex:/\A[0-9]{1,6}(?:\.[0-9]{1,3})?\z/'],
            'items.*.quoted_price' => ['required', 'string', Money::INPUT_RULE],
            'items.*.quoted_unit' => ServiceFields::RULES['unit'],
        ];
    }

    public function attributes(): array
    {
        return __('jobs.fields') + __('counter_sales.fields');
    }

    protected function getRedirectUrl(): string
    {
        return route('invoices.counter');
    }
}
