<?php

namespace App\Http\Requests;

use App\VoterCandidates;
use App\VoterRecords;
use App\VoterSlips;
use Illuminate\Foundation\Http\FormRequest;

/** What is typed and uploaded for one candidate. */
class SaveVoterCandidateRequest extends FormRequest
{
    public function authorize(): bool
    {
        $workspace = $this->attributes->get('voterSlipWorkspace');

        return $workspace !== null && VoterSlips::allows($workspace->tenant_id);
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('phone'))) {
            $this->merge(['phone' => VoterRecords::latinDigits($this->input('phone'))]);
        }
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        return VoterCandidates::rules();
    }
}
