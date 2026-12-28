<?php

namespace App;

/**
 * Bangladesh's districts with their upazilas and metropolitan police thanas, in resources/data/bd-locations.json.
 * The English name is what is stored.
 *
 * District and upazila names come from github.com/nuhil/bangladesh-geocode (MIT, © Nuhil Mehdy); the thanas were
 * added by hand.
 */
final class BdLocations
{
    /** @return list<array{en: string, bn: string, areas: list<array{en: string, bn: string}>}> */
    public static function all(): array
    {
        return once(fn (): array => json_decode((string) file_get_contents(resource_path('data/bd-locations.json')), true, flags: JSON_THROW_ON_ERROR));
    }

    /** @return list<string> */
    public static function districts(): array
    {
        return array_column(self::all(), 'en');
    }

    /** @return list<string> the upazilas and thanas of a district; none for a district that does not exist */
    public static function areas(string $district): array
    {
        $found = array_column(self::all(), 'areas', 'en')[$district] ?? [];

        return array_column($found, 'en');
    }
}
