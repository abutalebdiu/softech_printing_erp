<?php

namespace App;

final class ServiceCategoryFields
{
    public const TABLE = 'service_categories';

    public const RULES = [
        'name_bn' => ['required', 'string', 'max:120'],
        'name_en' => ['nullable', 'string', 'max:120'],
        'sort_order' => ['required', 'integer', 'min:0', 'max:2147483647'],
        'active' => ['required', 'boolean'],
    ];
}
