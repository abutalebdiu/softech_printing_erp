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
        // A correction takes no money; the job is billed from its own page.
        unset($rules['branch_id'], $rules['submission'], $rules['expected_total'], $rules['received'], $rules['rest'], $rules['method'], $rules['reference']);

        return [...$rules, 'version' => ['required', 'integer', 'min:1']];
    }
}
