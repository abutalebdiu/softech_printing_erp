<?php

namespace App\Http\Requests;

use App\VoterSlips;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** A polling centre, and which of the shop's lists vote there. */
class SaveVoterCentreRequest extends FormRequest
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
            'name' => ['required', 'string', 'max:150', Rule::unique('voter_centres', 'name')->where('tenant_id', $tenantId)->ignore($this->route('centre'))],
            'address' => ['nullable', 'string', 'max:200'],
            'note' => ['nullable', 'string', 'max:200'],
            'lists' => ['sometimes', 'array', 'list', 'max:500'],
            'lists.*' => ['integer', Rule::exists('voter_lists', 'id')->where('tenant_id', $tenantId)],
        ];
    }
}
