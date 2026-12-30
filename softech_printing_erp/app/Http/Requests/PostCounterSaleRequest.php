<?php

namespace App\Http\Requests;

use App\Money;

class PostCounterSaleRequest extends PostJobInvoiceRequest
{
    protected function prepareForValidation(): void
    {
        parent::prepareForValidation();
        $items = $this->input('items');
        if (is_array($items)) {
            $this->merge(['items' => array_map(function (mixed $line): mixed {
                if (! is_array($line)) {
                    return $line;
                }
                foreach (['quantity', 'quoted_price'] as $key) {
                    if (is_string($line[$key] ?? null)) {
                        $line[$key] = Money::normalizeInput($line[$key]);
                    }
                }

                return $line;
            }, $items)]);
        }
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return [
            ...$this->billMoneyRules(),
            'branch_id' => ['required', 'integer', 'min:1'],
            'submission' => ['required', 'uuid'],
            'customer_id' => ['nullable', 'integer', 'min:1'],
            'items' => ['required', 'array', 'list', 'min:1', 'max:20'],
            // A line is a service from the shop's list, or one typed at the counter with its own name and price, so that
            // a shop needs no list to make a bill.
            'items.*' => ['required', 'array:service_id,label,quantity,quoted_price,quoted_unit'],
            'items.*.service_id' => ['nullable', 'integer', 'min:1', 'distinct'],
            'items.*.label' => ['nullable', 'required_without:items.*.service_id', 'string', 'max:200'],
            'items.*.quantity' => ['required', 'string', 'regex:/\A[0-9]{1,6}(?:\.[0-9]{1,3})?\z/'],
            'items.*.quoted_price' => ['required', 'string', Money::INPUT_RULE],
            'items.*.quoted_unit' => ['nullable', 'required_with:items.*.service_id', 'in:page,sheet,item,job,hour'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['items.*.label.required_without' => __('counter_sales.name_required')];
    }

    public function attributes(): array
    {
        return __('jobs.fields') + __('counter_sales.fields') + parent::attributes();
    }

    protected function getRedirectUrl(): string
    {
        return route('invoices.counter');
    }
}
