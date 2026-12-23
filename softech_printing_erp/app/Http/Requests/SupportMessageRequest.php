<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** A reply to a ticket. Who may send it is checked, under a lock, where the message is saved. */
class SupportMessageRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        return ['body' => ['required', 'string', 'min:2', 'max:4000']];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return __('support.fields');
    }
}
