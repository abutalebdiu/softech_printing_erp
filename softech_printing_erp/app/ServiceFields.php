<?php

namespace App;

final class ServiceFields
{
    public const TABLE = 'services';

    public const RULES = [
        'name_bn' => ['required', 'string', 'max:140'],
        'name_en' => ['nullable', 'string', 'max:140'],
        'category_id' => ['required', 'integer', 'min:1'],
        'unit' => ['required', 'in:page,sheet,item,job,hour'],
        'base_price' => ['required', 'string', 'regex:/\\A[0-9]{1,16}(?:\\.[0-9]{1,2})?\\z/'],
        'is_public' => ['required', 'boolean'],
        'active' => ['required', 'boolean'],
    ];
}
