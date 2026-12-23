<?php

namespace App\Http\Requests;

use App\Money;
use App\PrintCost;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/** A print job to price (FR-23-01 to 23-08, 23-11), and with the extra fields below a quote to keep (23-12). */
class PrintJobRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->attributes->has('printCostWorkspace');
    }

    protected function prepareForValidation(): void
    {
        $this->merge(self::digits($this->all()));
    }

    /**
     * Digits typed in Bangla count as digits.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public static function digits(array $data): array
    {
        foreach (['pages', 'copies', 'gsm', 'rate_version', 'expected_total'] as $key) {
            if (is_string($data[$key] ?? null)) {
                $data[$key] = Money::normalizeInput($data[$key]);
            }
        }

        return $data;
    }

    /**
     * @param  array<string, mixed>|null  $rules  the shop's current rate card, null when it has none
     * @return array<string, list<mixed>>
     */
    public static function rulesFor(?array $rules): array
    {
        return [
            'size' => ['required', 'string', Rule::in(array_keys($rules['sizes'] ?? []))],
            'gsm' => ['required', 'integer', 'min:1', 'max:1000'],
            'color' => ['required', Rule::in(PrintCost::COLORS)],
            'duplex' => ['required', 'boolean'],
            'lamination' => ['required', Rule::in(['none', ...PrintCost::LAMINATIONS])],
            'binding' => ['nullable', 'string', 'max:8'],
            'pages' => ['required', 'integer', 'min:1', 'max:'.PrintCost::MAX_PAGES],
            'copies' => ['required', 'integer', 'min:1', 'max:'.PrintCost::MAX_COPIES],
            'urgent' => ['required', 'boolean'],
        ];
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        $card = $this->attributes->get('printCostRates');

        return [
            ...self::rulesFor($card['rules'] ?? null),
            'submission' => ['required', 'uuid'],
            'rate_version' => ['required', 'integer', 'min:1'],
            'expected_total' => ['required', 'string', Money::INPUT_RULE],
            'note' => ['nullable', 'string', 'max:120'],
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            $card = $this->attributes->get('printCostRates');
            if ($card === null) {
                $validator->errors()->add('quote', __('print_cost.no_rates'));
            } elseif (! $validator->errors()->hasAny(['size', 'gsm', 'color', 'lamination', 'binding', 'duplex'])) {
                foreach (PrintCost::unavailable($card['rules'], $validator->getData()) as $field => $message) {
                    $validator->errors()->add($field, $message);
                }
            }
        });
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return __('print_cost.fields');
    }
}
