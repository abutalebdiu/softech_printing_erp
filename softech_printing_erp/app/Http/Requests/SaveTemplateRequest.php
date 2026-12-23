<?php

namespace App\Http\Requests;

use App\TemplateLibrary;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class SaveTemplateRequest extends FormRequest
{
    public function authorize(): bool
    {
        return TemplateLibrary::canManage($this->user(), $this->attributes->get('templateWorkspace')->tenant_id);
    }

    /** @return array<string, list<mixed>> */
    public function rules(): array
    {
        $existing = $this->route('template') !== null;

        return [
            'category_id' => ['required', 'integer', 'min:1'],
            'type' => ['required', 'string', Rule::in(TemplateLibrary::TYPES)],
            'title_bn' => ['required', 'string', 'max:150'],
            'title_en' => ['nullable', 'string', 'max:150'],
            'locale' => ['required', 'string', Rule::in(TemplateLibrary::LOCALES)],
            'fields' => ['present', 'array', 'list', 'max:'.TemplateLibrary::MAX_FIELDS],
            'fields.*.key' => ['required', 'string', 'distinct', 'regex:'.TemplateLibrary::KEY_PATTERN],
            'fields.*.label' => ['required', 'string', 'max:80'],
            'fields.*.type' => ['required', 'string', Rule::in(TemplateLibrary::FIELD_TYPES)],
            'fields.*.required' => ['required', 'boolean'],
            'page' => ['required', 'string', Rule::in(TemplateLibrary::PAGES)],
            'title' => ['nullable', 'string', 'max:150'],
            'title_align' => ['required', 'string', Rule::in(['left', 'center'])],
            'body' => [$this->boolean('publish') ? 'required' : 'nullable', 'string', 'max:'.TemplateLibrary::MAX_BODY],
            'publish' => ['sometimes', 'boolean'],
            'revision' => [$existing ? 'required' : 'prohibited', 'integer', 'min:1'],
        ];
    }

    public function attributes(): array
    {
        return __('templates.fields');
    }

    protected function getRedirectUrl(): string
    {
        $id = $this->route('template');

        return $id === null ? route('templates.create') : route('templates.edit', $id);
    }
}
