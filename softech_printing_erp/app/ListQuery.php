<?php

namespace App;

use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;

/**
 * What a list page reads from its address: the words typed in the search box (`q`) and the column to sort by
 * (`sort`, `dir`). Everything is checked here, so a list only sorts by columns it chose and only searches the
 * columns it names.
 */
final class ListQuery
{
    /** The most characters of a search that are used. */
    public const TERM_LIMIT = 60;

    /** The search words: on one line, trimmed and cut to {@see self::TERM_LIMIT} characters. */
    public static function term(Request $request): string
    {
        $raw = $request->query('q');
        if (! is_string($raw)) {
            return '';
        }
        $line = preg_replace('/[\x00-\x1f\x7f\s]+/u', ' ', $raw) ?? '';

        return mb_substr(trim($line), 0, self::TERM_LIMIT);
    }

    /**
     * Keep the rows where any of the columns contains the term. A `%` or `_` typed by the person is searched for as
     * itself. The columns are names written in the code, never taken from the request.
     *
     * @param  list<string>  $columns
     */
    public static function contains(Builder $query, string $term, array $columns): Builder
    {
        if ($term === '') {
            return $query;
        }
        $pattern = '%'.strtr($term, ['!' => '!!', '%' => '!%', '_' => '!_']).'%';

        return $query->where(function (Builder $group) use ($columns, $pattern): void {
            foreach ($columns as $column) {
                $group->orWhereRaw($column." LIKE ? ESCAPE '!'", [$pattern]);
            }
        });
    }

    /** A day chosen on a list page (`from` or `to`), or null when it is missing or not a real date. */
    public static function day(Request $request, string $key): ?string
    {
        $value = $request->query($key);
        if (! is_string($value) || preg_match('/\A(20[0-9]{2})-([0-9]{2})-([0-9]{2})\z/', $value, $parts) !== 1) {
            return null;
        }

        return checkdate((int) $parts[2], (int) $parts[3], (int) $parts[1]) ? $value : null;
    }

    /** Keep the rows whose instant falls on the chosen days, as days are counted in Bangladesh. Instants are stored in UTC. */
    public static function between(Builder $query, string $column, ?string $from, ?string $to): Builder
    {
        if ($from !== null) {
            $query->where($column, '>=', CarbonImmutable::parse($from, Cashbook::TIMEZONE)->utc()->toDateTimeString());
        }
        if ($to !== null) {
            $query->where($column, '<', CarbonImmutable::parse($to, Cashbook::TIMEZONE)->addDay()->utc()->toDateTimeString());
        }

        return $query;
    }

    /**
     * The sort the address asks for, or the default one. Each allowed sort names the direction it starts in.
     *
     * @param  array<string, 'asc'|'desc'>  $allowed
     * @return array{sort: string, dir: 'asc'|'desc'}
     */
    public static function sort(Request $request, array $allowed, string $default): array
    {
        $sort = $request->query('sort');
        $sort = is_string($sort) && array_key_exists($sort, $allowed) ? $sort : $default;
        $dir = $request->query('dir');

        return ['sort' => $sort, 'dir' => in_array($dir, ['asc', 'desc'], true) ? $dir : $allowed[$sort]];
    }

    /**
     * What the links to the other pages of a list carry along: the search, and the sort only when the address chose one.
     *
     * @param  array{sort: string, dir: 'asc'|'desc'}  $order
     * @return array<string, string>
     */
    public static function carried(Request $request, string $term, array $order): array
    {
        return array_filter([
            'q' => $term,
            'sort' => $request->query('sort') === null ? null : $order['sort'],
            'dir' => $request->query('dir') === null ? null : $order['dir'],
        ]);
    }
}
