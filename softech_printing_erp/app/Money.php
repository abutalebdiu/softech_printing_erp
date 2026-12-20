<?php

namespace App;

final class Money
{
    public const INPUT_RULE = 'regex:/\A[0-9]{1,16}(?:\.[0-9]{1,2})?\z/';

    public static function normalizeInput(string $amount): string
    {
        return str_replace(mb_str_split('০১২৩৪৫৬৭৮৯'), str_split('0123456789'), trim($amount));
    }

    public static function decimal(string $amount): string
    {
        [$whole, $fraction] = array_pad(explode('.', $amount, 2), 2, '');

        return (ltrim($whole, '0') ?: '0').'.'.str_pad($fraction, 2, '0');
    }
}
