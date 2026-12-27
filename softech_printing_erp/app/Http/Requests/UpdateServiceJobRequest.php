<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;

/** A correction to a job: the same fields as a new job, checked against the version the person was looking at. */
class UpdateServiceJobRequest extends CreateServiceJobRequest
{
    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $rules = parent::rules();
        unset($rules['branch_id'], $rules['submission']);

        return [...$rules, 'version' => ['required', 'integer', 'min:1']];
    }
}
