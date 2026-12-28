<?php

namespace App;

/**
 * Bangladesh's districts with their upazilas and metropolitan police thanas, in resources/data/bd-locations.json,
 * which also fills the districts and upazilas tables. An id, once given, is never reused or renumbered: accounts
 * point at it. A new place therefore takes the next free number and needs a migration that inserts its row.
 *
 * District and upazila names come from github.com/nuhil/bangladesh-geocode (MIT, © Nuhil Mehdy); the thanas were
 * added by hand.
 *
 * @phpstan-type Area array{id: int, en: string, bn: string}
 */
final class BdLocations
{
    /** @return list<array{id: int, en: string, bn: string, areas: list<Area>}> */
    public static function all(): array
    {
        return once(fn (): array => json_decode((string) file_get_contents(resource_path('data/bd-locations.json')), true, flags: JSON_THROW_ON_ERROR));
    }

    /** @return list<int> */
    public static function districtIds(): array
    {
        return array_column(self::all(), 'id');
    }

    /** @return list<int> the upazilas and thanas of a district; none for a district that does not exist */
    public static function areaIds(int $districtId): array
    {
        return array_column(array_column(self::all(), 'areas', 'id')[$districtId] ?? [], 'id');
    }
}
