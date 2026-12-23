<?php

namespace App\Http\Requests;

use App\Money;
use App\PrintCost;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

/** The prices of a shop for the print cost calculator. */
class SavePrintRatesRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->attributes->has('printCostWorkspace');
    }

    protected function prepareForValidation(): void
    {
        $normalize = function (mixed $value) use (&$normalize): mixed {
            return is_array($value) ? array_map($normalize, $value) : (is_string($value) ? Money::normalizeInput($value) : $value);
        };
        $this->merge($normalize($this->all()));
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        $rate = ['nullable', 'string', PrintCost::RATE_RULE];

        return [
            'version' => ['required', 'integer', 'min:0'],
            'sizes' => ['required', 'array:'.implode(',', PrintCost::SIZES), 'min:1'],
            'sizes.*' => ['required', 'array:bw,color,papers,lamination'],
            'sizes.*.bw' => $rate,
            'sizes.*.color' => $rate,
            'sizes.*.papers' => ['required', 'array', 'list', 'min:1', 'max:'.PrintCost::MAX_PAPERS],
            'sizes.*.papers.*' => ['required', 'array:gsm,price'],
            'sizes.*.papers.*.gsm' => ['required', 'integer', 'min:40', 'max:500'],
            'sizes.*.papers.*.price' => ['required', 'string', PrintCost::RATE_RULE],
            'sizes.*.lamination' => ['nullable', 'array:'.implode(',', PrintCost::LAMINATIONS)],
            'sizes.*.lamination.matt' => $rate,
            'sizes.*.lamination.gloss' => $rate,
            'binding' => ['nullable', 'array', 'list', 'max:'.PrintCost::MAX_BINDINGS],
            'binding.*' => ['required', 'array:name_bn,name_en,price'],
            'binding.*.name_bn' => ['required', 'string', 'max:60'],
            'binding.*.name_en' => ['nullable', 'string', 'max:60'],
            'binding.*.price' => ['required', 'string', PrintCost::RATE_RULE],
            'discounts' => ['nullable', 'array', 'list', 'max:'.PrintCost::MAX_TIERS],
            'discounts.*' => ['required', 'array:min_sides,percent'],
            'discounts.*.min_sides' => ['required', 'integer', 'min:1', 'max:100000000'],
            'discounts.*.percent' => ['required', 'string', PrintCost::PERCENT_RULE, 'numeric', 'gt:0', 'max:90'],
            'minimum' => ['required', 'string', PrintCost::RATE_RULE],
            'urgent_percent' => ['required', 'string', PrintCost::PERCENT_RULE, 'numeric', 'max:200'],
            'urgent_flat' => ['required', 'string', PrintCost::RATE_RULE],
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            if ($validator->errors()->isNotEmpty()) {
                return;
            }
            $data = $validator->validated();
            foreach ($data['sizes'] as $name => $size) {
                if (($size['bw'] ?? null) === null && ($size['color'] ?? null) === null) {
                    $validator->errors()->add("sizes.$name.bw", __('print_cost.size_needs_rate'));
                }
                $weights = array_column($size['papers'], 'gsm');
                if (count($weights) !== count(array_unique(array_map('intval', $weights)))) {
                    $validator->errors()->add("sizes.$name.papers.0.gsm", __('print_cost.duplicate_gsm'));
                }
            }

            $tiers = array_values($data['discounts'] ?? []);
            usort($tiers, fn (array $a, array $b): int => (int) $a['min_sides'] <=> (int) $b['min_sides']);
            foreach ($tiers as $index => $tier) {
                $previous = $tiers[$index - 1] ?? null;
                if ($previous !== null && ((int) $previous['min_sides'] === (int) $tier['min_sides'] || (float) $previous['percent'] >= (float) $tier['percent'])) {
                    $position = array_search($tier, array_values($data['discounts']), true);
                    $validator->errors()->add('discounts.'.($position === false ? 0 : $position).'.percent', __('print_cost.tiers_must_grow'));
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
