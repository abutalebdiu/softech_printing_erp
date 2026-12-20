<?php

namespace App\Http\Requests;

use App\Money;
use App\ServiceJobs;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class CreateServiceJobRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->attributes->has('customerWorkspace');
    }

    protected function prepareForValidation(): void
    {
        $items = $this->input('items');
        if (! is_array($items)) {
            return;
        }
        $this->merge(['items' => array_map(function (mixed $line): mixed {
            if (is_array($line) && is_string($line['quantity'] ?? null)) {
                $line['quantity'] = str_replace(mb_str_split('০১২৩৪৫৬৭৮৯'), str_split('0123456789'), $line['quantity']);
            }

            return $line;
        }, $items)]);
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        return [
            'branch_id' => ['required', 'integer', 'min:1'],
            'submission' => ['required', 'uuid'],
            'customer_id' => ['nullable', 'integer', 'min:1'],
            'priority' => ['required', Rule::in(ServiceJobs::PRIORITIES)],
            'due_at' => ['nullable', 'date_format:Y-m-d\TH:i'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'items' => ['required', 'array', 'list', 'min:1', 'max:20'],
            'items.*' => ['required', 'array:service_id,quantity,quoted_price'],
            'items.*.service_id' => ['required', 'integer', 'min:1', 'distinct'],
            'items.*.quantity' => ['required', 'string', 'regex:/\A[0-9]{1,6}(?:\.[0-9]{1,3})?\z/', 'numeric', 'min:0.001'],
            'items.*.quoted_price' => ['required', 'string', Money::INPUT_RULE],
        ];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return __('jobs.fields');
    }
}
