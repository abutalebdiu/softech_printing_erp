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

    /** An amount such as "250.50" in the smallest unit (poisha), so that sums and shares are whole numbers. */
    public static function minor(string $amount): int
    {
        [$whole, $fraction] = explode('.', self::decimal($amount), 2);

        return (int) $whole * 100 + (int) $fraction;
    }

    public static function fromMinor(int $minor): string
    {
        return intdiv($minor, 100).'.'.str_pad((string) ($minor % 100), 2, '0', STR_PAD_LEFT);
    }
}
