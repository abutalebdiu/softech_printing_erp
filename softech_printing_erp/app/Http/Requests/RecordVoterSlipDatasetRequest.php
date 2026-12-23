<?php

namespace App\Http\Requests;

use App\VoterSlips;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

/**
 * What a shop tells the server about the list kept on its computer: that one was loaded, or that it was deleted.
 * Only a count, a date and a reason. No name, number or voter detail is accepted, and unknown fields are dropped.
 */
class RecordVoterSlipDatasetRequest extends FormRequest
{
    public function authorize(): bool
    {
        $workspace = $this->attributes->get('voterSlipWorkspace');

        return $workspace !== null && ($this->input('event') !== 'imported' || VoterSlips::allows($workspace->tenant_id));
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        $loaded = $this->input('event') === 'imported';

        return [
            'event' => ['required', 'string', 'in:imported,wiped'],
            'rows' => ['required', 'integer', 'min:'.($loaded ? 1 : 0), 'max:'.VoterSlips::DATASET_LIMIT],
            'expires_on' => $loaded ? ['required', 'date_format:Y-m-d'] : ['prohibited'],
            'reason' => $loaded ? ['prohibited'] : ['required', 'string', 'in:'.implode(',', VoterSlips::WIPE_REASONS)],
        ];
    }

    /** @return list<callable> */
    public function after(): array
    {
        return [function (Validator $validator): void {
            if ($this->input('event') !== 'imported' || $validator->errors()->has('expires_on')) {
                return;
            }

            $workspace = $this->attributes->get('voterSlipWorkspace');
            $authorization = VoterSlips::authorization($workspace->tenant_id);
            $today = VoterSlips::today();
            $latest = min($authorization['valid_to'], now(VoterSlips::TIMEZONE)->addDays($authorization['retention_days'])->format('Y-m-d'));

            if ($this->input('expires_on') < $today || $this->input('expires_on') > $latest) {
                $validator->errors()->add('expires_on', __('voter_slips.expiry_range'));
            }
        }];
    }
}
