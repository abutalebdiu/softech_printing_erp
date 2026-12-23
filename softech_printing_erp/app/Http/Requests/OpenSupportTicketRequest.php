<?php

namespace App\Http\Requests;

use App\SupportTickets;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class OpenSupportTicketRequest extends FormRequest
{
    public function authorize(): bool
    {
        SupportTickets::ownedShop($this);

        return true;
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        return [
            'subject' => ['required', 'string', 'min:3', 'max:180'],
            'body' => ['required', 'string', 'min:5', 'max:4000'],
            'priority' => ['required', Rule::in(SupportTickets::PRIORITIES)],
        ];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return __('support.fields');
    }
}
