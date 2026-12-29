<?php

namespace App\Http\Requests;

use App\VoterBackup;
use App\VoterSlips;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** An unlocked backup sent back to the server. Every row in it is checked again as it is added. */
class RestoreVoterBackupRequest extends FormRequest
{
    public function authorize(): bool
    {
        $workspace = $this->attributes->get('voterSlipWorkspace');

        return $workspace !== null && VoterSlips::allows($workspace->tenant_id);
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        return [
            'version' => ['required', Rule::in([VoterBackup::VERSION])],
            'centres' => ['present', 'array', 'max:500'],
            'lists' => ['present', 'array', 'max:200'],
            'candidates' => ['present', 'array', 'max:500'],
        ];
    }
}
