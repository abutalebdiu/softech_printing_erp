<?php

namespace App;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

/**
 * M09: a copy of what a shop typed, to keep and to bring back. The browser locks it with a passphrase before it is
 * saved as a file, and unlocks it before it is sent back. The files the lists were read from are not part of it.
 * Bringing a copy back only adds what is missing: nothing already there is changed or removed.
 */
final class VoterBackup
{
    public const VERSION = 1;

    /**
     * @return array{version: int, centres: list<array<string, mixed>>, lists: list<array<string, mixed>>, candidates: list<array<string, mixed>>}
     */
    public static function export(int $tenantId): array
    {
        $centres = DB::table('voter_centres')->where('tenant_id', $tenantId)->orderBy('id')->get(['id', 'name', 'address', 'note'])->keyBy('id');

        return [
            'version' => self::VERSION,
            'centres' => $centres->map(fn (object $centre): array => ['name' => $centre->name, 'address' => $centre->address, 'note' => $centre->note])->values()->all(),
            'lists' => DB::table('voter_lists')->where('tenant_id', $tenantId)->orderBy('id')->get(['id', 'title', 'note', 'voter_centre_id', 'details'])
                ->map(fn (object $list): array => [
                    'title' => $list->title,
                    'note' => $list->note,
                    'centre' => $centres->get($list->voter_centre_id)?->name,
                    'details' => json_decode($list->details, true),
                    'voters' => VoterRecords::voters($tenantId, $list->id)->map(fn (array $voter): array => array_diff_key($voter, ['id' => 1]))->values()->all(),
                ])->values()->all(),
            'candidates' => DB::table('voter_candidates')->where('tenant_id', $tenantId)->orderBy('id')->get()
                ->map(fn (object $candidate): array => [
                    ...array_diff_key(VoterCandidates::describe($candidate), ['id' => 1, 'has_photo' => 1, 'has_symbol' => 1, 'has_poster' => 1]),
                    ...VoterCandidates::pictures($candidate),
                ])->values()->all(),
        ];
    }

    /**
     * Adds what a copy holds and the shop does not have: a centre by its name, a list by its title, a candidate by
     * name, post and ward. Anything that fails a check is left out and counted.
     *
     * @param  array<string, mixed>  $copy
     * @return array{centres: int, lists: int, voters: int, candidates: int, skipped: int}
     */
    public static function restore(int $tenantId, int $actorId, array $copy): array
    {
        $added = ['centres' => 0, 'lists' => 0, 'voters' => 0, 'candidates' => 0, 'skipped' => 0];

        DB::transaction(function () use (&$added, $actorId, $copy, $tenantId): void {
            $centres = self::restoreCentres($tenantId, self::rows($copy, 'centres'), $added);

            foreach (self::rows($copy, 'lists') as $list) {
                $title = is_string($list['title'] ?? null) ? mb_substr(trim($list['title']), 0, 160) : '';
                $voters = array_values(array_filter(array_map(VoterRecords::clean(...), array_slice(self::rows($list, 'voters'), 0, VoterRecords::LIST_LIMIT))));
                if ($title === '' || $voters === [] || DB::table('voter_lists')->where('tenant_id', $tenantId)->where('title', $title)->exists()) {
                    $added['skipped']++;

                    continue;
                }
                VoterRecords::create($tenantId, $actorId, [
                    'title' => $title,
                    'note' => is_string($list['note'] ?? null) ? mb_substr($list['note'], 0, 500) : null,
                    'voter_centre_id' => is_string($list['centre'] ?? null) ? ($centres[$list['centre']] ?? null) : null,
                    'details' => VoterRecords::details($list['details'] ?? []),
                ], $voters);
                $added['lists']++;
                $added['voters'] += count($voters);
            }

            foreach (self::rows($copy, 'candidates') as $candidate) {
                $checked = Validator::make(array_filter($candidate, fn (mixed $value): bool => $value !== ''), VoterCandidates::rules());
                if ($checked->fails()) {
                    $added['skipped']++;

                    continue;
                }
                $data = $checked->validated();
                $exists = DB::table('voter_candidates')->where('tenant_id', $tenantId)->where('name', $data['name'])->where('role', $data['role'])
                    ->where('ward', $data['ward'] ?? null)->exists();
                if ($exists) {
                    $added['skipped']++;

                    continue;
                }
                VoterCandidates::save($tenantId, null, $data);
                $added['candidates']++;
            }

            AuditLog::append(VoterSlips::RESTORED, VoterSlips::DATASET, $tenantId, $tenantId, $actorId, ['rows' => $added['voters'], 'lists' => $added['lists']]);
        });

        return $added;
    }

    /**
     * Matches the centres of a copy with the shop's own by name, adding the missing ones.
     *
     * @param  list<array<string, mixed>>  $copies
     * @param  array{centres: int, lists: int, voters: int, candidates: int, skipped: int}  $added
     * @return array<string, int>
     */
    private static function restoreCentres(int $tenantId, array $copies, array &$added): array
    {
        $ids = DB::table('voter_centres')->where('tenant_id', $tenantId)->pluck('id', 'name')->all();
        foreach ($copies as $centre) {
            $checked = Validator::make($centre, [
                'name' => ['required', 'string', 'max:150'],
                'address' => ['nullable', 'string', 'max:200'],
                'note' => ['nullable', 'string', 'max:200'],
            ]);
            if ($checked->fails()) {
                $added['skipped']++;

                continue;
            }
            $data = $checked->validated();
            if (! isset($ids[$data['name']])) {
                $ids[$data['name']] = DB::table('voter_centres')->insertGetId([...$data, 'tenant_id' => $tenantId, 'created_at' => now(), 'updated_at' => now()]);
                $added['centres']++;
            }
        }

        return $ids;
    }

    /**
     * The rows under one key of a copy, with anything that is not a row dropped.
     *
     * @param  array<string, mixed>  $copy
     * @return list<array<string, mixed>>
     */
    private static function rows(array $copy, string $key): array
    {
        return is_array($copy[$key] ?? null) ? array_values(array_filter($copy[$key], is_array(...))) : [];
    }
}
