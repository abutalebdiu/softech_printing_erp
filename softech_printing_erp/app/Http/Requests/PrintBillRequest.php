<?php

namespace App\Http\Requests;

use App\Http\Controllers\PrintBillController;
use App\InvoicePayments;
use App\Money;
use App\PrintBills;
use App\WorkspaceAccess;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** A print order's bill with its money (`print-bills.post`), or more money for a bill (`print-bills.receive`). */
class PrintBillRequest extends FormRequest
{
    public function authorize(): bool
    {
        $workspace = WorkspaceAccess::selected($this);

        return $workspace !== null && PrintBills::canBill($this->user(), $workspace->tenant_id);
    }

    protected function prepareForValidation(): void
    {
        $text = fn (mixed $value): mixed => is_string($value) ? Money::normalizeInput($value) : $value;
        $items = $this->input('items');
        if (is_array($items)) {
            $this->merge(['items' => array_map(fn (mixed $line): mixed => is_array($line)
                ? [...$line, 'quantity' => $text($line['quantity'] ?? null), 'price' => $text($line['price'] ?? null)]
                : $line, $items)]);
        }
        $reference = $this->input('reference');
        $this->merge([
            'received' => $text($this->input('received')),
            // Cash has no transaction number; what was left in the box is not kept.
            'reference' => $this->input('method') === 'cash' || ! is_string($reference) ? null : Str::upper(trim($reference)),
        ]);
        foreach (['submission', 'payment_key'] as $key) {
            if (is_string($this->input($key))) {
                $this->merge([$key => Str::lower($this->input($key))]);
            }
        }
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        $rules = [
            'payment_key' => ['required', 'uuid'],
            'received' => ['required', 'string', Money::INPUT_RULE],
            'method' => ['required', 'string', Rule::in(InvoicePayments::METHODS)],
            'reference' => [
                'nullable', 'string', 'max:120', InvoicePayments::REFERENCE_RULE,
                Rule::requiredIf(fn (): bool => $this->input('method') !== 'cash' && ! $this->nothingReceived()),
            ],
            'give' => ['required', 'boolean'],
        ];
        if ($this->routeIs('print-bills.receive')) {
            return $rules;
        }

        return [
            ...$rules,
            'submission' => ['required', 'uuid'],
            'save_customer' => ['required', 'boolean'],
            'rest' => ['nullable', 'string', 'in:discount,due'],
            'items' => ['required', 'array', 'list', 'min:1', 'max:20'],
            'items.*' => ['required', 'array:kind,service_id,label,quantity,price'],
            'items.*.kind' => ['nullable', 'string', Rule::in(PrintBills::kinds()), 'distinct'],
            'items.*.service_id' => ['nullable', 'integer', 'min:1', 'distinct'],
            'items.*.label' => ['nullable', 'required_without_all:items.*.kind,items.*.service_id', 'string', 'max:200'],
            'items.*.quantity' => ['required', 'string', 'regex:/\A[1-9][0-9]{0,5}\z/'],
            'items.*.price' => ['required', 'string', Money::INPUT_RULE],
        ];
    }

    /** The checked values in the shape PrintBills takes them. @return array<string, mixed> */
    public function payment(): array
    {
        return [
            ...$this->validated(),
            'reference' => $this->validated('reference'),
            'give' => $this->boolean('give'),
            'save_customer' => $this->boolean('save_customer'),
        ];
    }

    public function attributes(): array
    {
        $fields = __('orders.fields');

        return [
            'items' => $fields['items'], 'items.*.label' => $fields['label'], 'items.*.quantity' => $fields['quantity'],
            'items.*.price' => $fields['price'], 'received' => $fields['received'], 'method' => $fields['method'],
            'reference' => $fields['reference'],
        ];
    }

    protected function getRedirectUrl(): string
    {
        return PrintBillController::backUrl($this, (int) $this->route('order'));
    }

    private function nothingReceived(): bool
    {
        $received = $this->input('received');

        return is_string($received) && preg_match('/\A0+(\.0+)?\z/', $received) === 1;
    }
}
