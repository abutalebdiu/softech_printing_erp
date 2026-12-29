<?php

namespace App\Http\Requests;

use App\VoterRecords;
use App\VoterSlips;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Validator;

/** One voter typed or corrected by hand. */
class SaveVoterRequest extends FormRequest
{
    public function authorize(): bool
    {
        $workspace = $this->attributes->get('voterSlipWorkspace');

        return $workspace !== null && VoterSlips::allows($workspace->tenant_id);
    }

    protected function prepareForValidation(): void
    {
        foreach (['serial', 'voter_no'] as $field) {
            if (is_string($this->input($field))) {
                $this->merge([$field => str_replace(' ', '', VoterRecords::latinDigits($this->input($field)))]);
            }
        }
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        $rules = [
            'serial' => ['nullable', 'integer', 'min:1', 'max:999999'],
            'voter_no' => ['required', 'string', 'regex:/\A[0-9]{4,20}\z/'],
            'birth_date' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:1900-01-01', 'before_or_equal:'.VoterSlips::today()],
        ];
        foreach (VoterRecords::LENGTHS as $field => $length) {
            $rules[$field] = [$field === 'name' ? 'required' : 'nullable', 'string', 'max:'.$length];
        }

        return $rules;
    }

    /** @return list<callable> */
    public function after(): array
    {
        return [function (Validator $validator): void {
            if ($validator->errors()->isNotEmpty()) {
                return;
            }
            $voterNo = (string) $this->input('voter_no');
            if (in_array(strlen($voterNo), VoterRecords::NID_LENGTHS, true)) {
                $validator->errors()->add('voter_no', __('voter_slips.nid'));
            }
            foreach (array_keys(VoterRecords::LENGTHS) as $field) {
                if (VoterRecords::hasLongNumber((string) $this->input($field))) {
                    $validator->errors()->add($field, __('voter_slips.long_number'));
                }
            }
            $taken = DB::table('voters')->where('tenant_id', $this->attributes->get('voterSlipWorkspace')->tenant_id)
                ->where('voter_list_id', (int) $this->route('list'))->where('voter_no', $voterNo)
                ->where('id', '!=', (int) $this->route('voter'))->exists();
            if ($taken) {
                $validator->errors()->add('voter_no', __('voter_slips.duplicate_voter'));
            }
        }];
    }
}
