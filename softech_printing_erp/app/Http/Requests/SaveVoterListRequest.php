<?php

namespace App\Http\Requests;

use App\VoterSlips;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** The words about a list that can be changed after it was saved. Its voters are changed one at a time. */
class SaveVoterListRequest extends FormRequest
{
    public function authorize(): bool
    {
        $workspace = $this->attributes->get('voterSlipWorkspace');

        return $workspace !== null && VoterSlips::allows($workspace->tenant_id);
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        $tenantId = $this->attributes->get('voterSlipWorkspace')->tenant_id;

        return [
            'title' => ['required', 'string', 'max:160'],
            'note' => ['nullable', 'string', 'max:500'],
            'voter_centre_id' => ['nullable', 'integer', Rule::exists('voter_centres', 'id')->where('tenant_id', $tenantId)],
            'details' => ['present', 'array'],
        ];
    }
}
