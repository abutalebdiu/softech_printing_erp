<?php

namespace App\Http\Requests;

use App\InvoicePayments;
use App\Money;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** The money that may come with a bill: what was received, what becomes of the rest, and how it came. */
trait TakesBillMoney
{
    protected function normalizeBillMoney(): void
    {
        if (is_string($this->input('received'))) {
            $this->merge(['received' => Money::normalizeInput($this->input('received'))]);
        }
        // Cash has no transaction number; what was left in the box is not kept.
        $reference = $this->input('reference');
        $this->merge(['reference' => in_array($this->input('method'), ['cash', null], true) || ! is_string($reference) ? null : Str::upper(trim($reference))]);
    }

    /**
     * All of it may be left out, and then no money is recorded.
     *
     * @return array<string, list<mixed>>
     */
    protected function billMoneyRules(): array
    {
        return [
            'received' => ['nullable', 'string', Money::INPUT_RULE],
            'rest' => ['nullable', 'string', 'in:discount,due'],
            'method' => ['nullable', 'string', Rule::in(InvoicePayments::METHODS)],
            'reference' => [
                'nullable', 'string', 'max:120', InvoicePayments::REFERENCE_RULE,
                Rule::requiredIf(fn (): bool => ! in_array($this->input('method'), ['cash', null], true)
                    && preg_match('/[1-9]/', (string) $this->input('received')) === 1),
            ],
        ];
    }
}
