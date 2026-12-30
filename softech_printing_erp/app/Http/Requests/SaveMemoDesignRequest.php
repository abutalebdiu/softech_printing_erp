<?php

namespace App\Http\Requests;

use App\DeskTool;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class SaveMemoDesignRequest extends FormRequest
{
    /** The logo arrives inside the design, made small by the page. */
    private const LOGO_LIMIT = 300000;

    public function authorize(): bool
    {
        DeskTool::MemoBook->workspace($this);

        return true;
    }

    /** @return array<string, ValidationRule|array<mixed>|string> */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:100'],
            'design' => ['required', 'array:shop,style,kind,rows,rate,words,color,size,logo,serial,leaves,books,copies'],
            'design.shop' => ['required', 'array:name,tagline,owner,address,phone,note'],
            'design.shop.name' => ['required', 'string', 'max:120'],
            'design.shop.tagline' => ['nullable', 'string', 'max:160'],
            'design.shop.owner' => ['nullable', 'string', 'max:120'],
            'design.shop.address' => ['nullable', 'string', 'max:200'],
            'design.shop.phone' => ['nullable', 'string', 'max:60'],
            'design.shop.note' => ['nullable', 'string', 'max:160'],
            'design.style' => ['required', Rule::in(['classic', 'band', 'left', 'frame', 'corner', 'tint'])],
            'design.kind' => ['required', Rule::in(['memo', 'bill', 'challan', 'receipt'])],
            'design.rows' => ['required', 'integer', 'between:4,24'],
            'design.rate' => ['required', 'boolean'],
            'design.words' => ['required', 'boolean'],
            'design.color' => ['required', Rule::in(['#174ea6', '#0b6b3a', '#9b1c1c', '#111111'])],
            'design.size' => ['required', Rule::in(['a5', 'a6', 'demy8'])],
            'design.logo' => ['nullable', 'string', 'max:'.self::LOGO_LIMIT, 'regex:/^data:image\/png;base64,[A-Za-z0-9+\/]+={0,2}$/'],
            'design.serial' => ['required', 'integer', 'between:1,999999'],
            'design.leaves' => ['required', 'integer', 'between:10,500'],
            'design.books' => ['required', 'integer', 'between:1,500'],
            'design.copies' => ['required', 'integer', 'in:1,2'],
        ];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return ['name' => __('memo.name'), 'design.shop.name' => __('memo.shop_name'), 'design.logo' => __('memo.logo')];
    }
}
