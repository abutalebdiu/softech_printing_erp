<?php

namespace App;

use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;

final class ServiceFields
{
    public const TABLE = 'services';

    /** Units that are counted, so half of one is a typing mistake. Time is the only unit sold in parts. */
    public const WHOLE_UNITS = ['page', 'sheet', 'item', 'job'];

    public static function fractionNotAllowed(string $unit, string $quantity): bool
    {
        return in_array($unit, self::WHOLE_UNITS, true) && ! BigDecimal::of($quantity)->toScale(0, RoundingMode::Down)->isEqualTo($quantity);
    }

    public const RULES = [
        'name_bn' => ['required', 'string', 'max:140'],
        'name_en' => ['nullable', 'string', 'max:140'],
        'category_id' => ['required', 'integer', 'min:1'],
        'unit' => ['required', 'in:page,sheet,item,job,hour'],
        'base_price' => ['required', 'string', 'regex:/\\A[0-9]{1,16}(?:\\.[0-9]{1,2})?\\z/'],
        'unit_cost' => ['nullable', 'string', 'regex:/\\A[0-9]{1,16}(?:\\.[0-9]{1,2})?\\z/'],
        'is_public' => ['required', 'boolean'],
        'active' => ['required', 'boolean'],
    ];
}
