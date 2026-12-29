<?php

namespace App\Http\Requests;

use App\VoterRecords;
use App\VoterSlips;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** The choices of one run of slips: whose, for which voters, in what order, how they look and who prints them. */
class MakeVoterSlipsRequest extends FormRequest
{
    public const DESIGNS = ['tall', 'banner', 'symbol', 'wide', 'compact'];

    public const SIZES = [4, 6, 8, 10, 14];

    public const FIELDS = ['father', 'mother', 'address', 'area', 'birth_date'];

    public const WHO = ['all', 'range', 'some'];

    public const SORTS = ['serial', 'address', 'name'];

    public function authorize(): bool
    {
        $workspace = $this->attributes->get('voterSlipWorkspace');

        return $workspace !== null && VoterSlips::allows($workspace->tenant_id);
    }

    protected function prepareForValidation(): void
    {
        foreach (['from', 'to'] as $field) {
            if (is_string($this->input($field))) {
                $this->merge([$field => VoterRecords::latinDigits($this->input($field))]);
            }
        }
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        $tenantId = $this->attributes->get('voterSlipWorkspace')->tenant_id;
        $who = $this->input('who');

        return [
            'candidate' => ['nullable', 'integer', Rule::exists('voter_candidates', 'id')->where('tenant_id', $tenantId)],
            'who' => ['required', Rule::in(self::WHO)],
            'lists' => [$who === 'some' ? 'nullable' : 'required', 'array', 'list', 'max:200'],
            'lists.*' => ['integer', 'distinct', Rule::exists('voter_lists', 'id')->where('tenant_id', $tenantId)],
            'from' => [$who === 'range' ? 'required' : 'nullable', 'integer', 'min:1', 'max:999999'],
            'to' => [$who === 'range' ? 'required' : 'nullable', 'integer', 'min:1', 'max:999999', 'gte:from'],
            'picked' => [$who === 'some' ? 'required' : 'nullable', 'array', 'list', 'max:'.VoterSlips::BATCH_LIMIT],
            'picked.*' => ['integer', 'distinct'],
            'sort' => ['required', Rule::in(self::SORTS)],
            'design' => ['nullable', 'required_with:candidate', Rule::in(self::DESIGNS)],
            'size' => ['required', Rule::in(self::SIZES)],
            'language' => ['required', Rule::in(['bn', 'en'])],
            'fields' => ['present', 'array', 'list'],
            'fields.*' => [Rule::in(self::FIELDS)],
            'printer_name' => ['required', 'string', 'max:60'],
            'printer_address' => ['required', 'string', 'max:100'],
            'printer_phone' => ['required', 'string', 'max:20'],
            'printed_on' => ['required', 'date_format:Y-m-d'],
        ];
    }
}
