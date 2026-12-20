<?php

namespace App\Http\Requests;

use App\PrinterProfiles;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class SavePrinterProfileRequest extends FormRequest
{
    public function authorize(): bool
    {
        return PrinterProfiles::canManage($this->user(), $this->attributes->get('printerWorkspace')->tenant_id);
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('code'))) {
            $this->merge(['code' => Str::upper(trim($this->input('code')))]);
        }
        if (is_string($this->input('copies'))) {
            $this->merge(['copies' => str_replace(mb_str_split('০১২৩৪৫৬৭৮৯'), str_split('0123456789'), trim($this->input('copies')))]);
        }
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        $kind = $this->input('kind');
        $papers = is_string($kind) ? PrinterProfiles::PAPER_SIZES[$kind] ?? [] : [];

        return [
            'branch_id' => ['required', 'integer', 'min:1'],
            'code' => ['required', 'string', 'max:32', 'regex:/\A[A-Z0-9][A-Z0-9_-]*\z/'],
            'name' => ['required', 'string', 'max:120'],
            'kind' => ['required', 'string', Rule::in(array_keys(PrinterProfiles::PAPER_SIZES))],
            'paper_sizes' => ['required', 'array', 'list', 'min:1', 'max:4'],
            'paper_sizes.*' => ['required', 'string', 'distinct', Rule::in($papers)],
            'default_paper' => ['required', 'string', Rule::in($papers)],
            'copies' => ['required', 'integer', 'min:1', 'max:'.PrinterProfiles::MAX_COPIES],
            'color_mode' => ['required', 'string', Rule::in($kind === 'thermal' ? ['grayscale'] : ['color', 'grayscale'])],
            'version' => [$this->route('printer') === null ? 'prohibited' : 'required', 'integer', 'min:1'],
        ];
    }

    /** @return list<callable> */
    public function after(): array
    {
        return [function (Validator $validator): void {
            if ($validator->errors()->isEmpty() && ! in_array($this->input('default_paper'), $this->input('paper_sizes'), true)) {
                $validator->errors()->add('default_paper', __('printers.default_not_supported'));
            }
        }];
    }

    public function attributes(): array
    {
        return __('printers.fields');
    }

    protected function getRedirectUrl(): string
    {
        $id = $this->route('printer');

        return $id === null ? route('printers.create') : route('printers.edit', $id);
    }
}
