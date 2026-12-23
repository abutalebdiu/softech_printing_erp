<?php

namespace App\Http\Requests;

use App\SitePages;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;

class SaveSitePageRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->canManagePlans() ?? false;
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('slug'))) {
            $this->merge(['slug' => Str::lower(trim($this->input('slug')))]);
        }
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        return [
            'slug' => $this->route('page') === null ? ['required', 'string', 'max:120', 'regex:'.SitePages::SLUG_PATTERN] : ['exclude'],
            'title_bn' => ['required', 'string', 'max:180'],
            'title_en' => ['nullable', 'string', 'max:180'],
            'body_bn' => ['required', 'string', 'max:20000'],
            'body_en' => ['nullable', 'string', 'max:20000'],
            'description_bn' => ['nullable', 'string', 'max:200'],
            'description_en' => ['nullable', 'string', 'max:200'],
            'published' => ['required', 'boolean'],
        ];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return __('cms.fields');
    }
}
