<?php

namespace App\Http\Requests;

use App\VoterSlips;
use Illuminate\Foundation\Http\FormRequest;

/** A platform reviewer records the written authorization a shop holds (FR-09-01). */
class RecordVoterSlipAuthorizationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->canReviewShops() ?? false;
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return [
            'reference' => ['required', 'string', 'min:3', 'max:100'],
            'authority' => ['required', 'string', 'min:3', 'max:150'],
            'election' => ['required', 'string', 'min:3', 'max:150'],
            'scope' => ['required', 'string', 'min:3', 'max:200'],
            'valid_from' => ['required', 'date_format:Y-m-d'],
            'valid_to' => ['required', 'date_format:Y-m-d', 'after_or_equal:valid_from', 'after_or_equal:'.VoterSlips::today()],
            'retention_days' => ['required', 'integer', 'min:1', 'max:'.VoterSlips::RETENTION_LIMIT],
            'reviewed' => ['accepted'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['reviewed.accepted' => __('voter_slips.review_required')];
    }
}
