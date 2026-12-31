<?php

namespace App;

use Carbon\CarbonImmutable;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\LazyCollection;
use Illuminate\Support\Str;

/**
 * M09: the voter lists a shop saves on the server, and the voters in them. Every method takes the shop it works
 * for, and no query leaves that shop. A voter's name, parents, address and birth date are encrypted before they
 * are written; the file a list came from is encrypted on the private disk.
 */
final class VoterRecords
{
    /** The most voters one list may hold. */
    public const LIST_LIMIT = 10_000;

    /** The most slips one run may make, and how many go into one PDF. */
    public const RUN_LIMIT = 10_000;

    /** The biggest file a list is taken from, in kilobytes. */
    public const FILE_LIMIT_KB = 25 * 1024;

    /** The columns of a voter that are encrypted. */
    public const SECRET = ['name', 'father', 'mother', 'address', 'birth_date'];

    /** What a list's cover and page headings say, kept as they were read. */
    public const DETAILS = ['gender', 'district', 'upazila', 'union', 'ward', 'area', 'area_no', 'post_office', 'post_code', 'published'];

    /** The lengths of a national ID number. A voter number on the Commission's list is never one of them. */
    public const NID_LENGTHS = [10, 13, 17];

    /** The most characters of each thing typed about a voter. */
    public const LENGTHS = ['name' => 120, 'father' => 120, 'mother' => 120, 'address' => 200, 'area' => 120];

    public const DISK = 'local';

    private const CHUNK = 1024 * 1024;

    public static function list(int $tenantId, int $listId): object
    {
        $list = DB::table('voter_lists')->where('tenant_id', $tenantId)->where('id', $listId)->first();
        abort_if($list === null, 404);

        return $list;
    }

    /** The lists of a shop with the name of each one's centre, newest first. */
    public static function lists(int $tenantId): Builder
    {
        return DB::table('voter_lists')
            ->leftJoin('voter_centres', 'voter_centres.id', '=', 'voter_lists.voter_centre_id')
            ->where('voter_lists.tenant_id', $tenantId)
            ->select('voter_lists.id', 'voter_lists.title', 'voter_lists.note', 'voter_lists.voter_count', 'voter_lists.voter_centre_id',
                'voter_lists.details', 'voter_lists.original_name', 'voter_lists.created_at', 'voter_centres.name as centre')
            ->orderByDesc('voter_lists.id');
    }

    /**
     * A row of the lists table: what a list is, and where its buttons lead. The row comes from {@see self::lists()}.
     *
     * @return array<string, mixed>
     */
    public static function listRow(object $list): array
    {
        $details = json_decode($list->details, true) ?: [];

        return [
            'id' => (int) $list->id,
            'title' => $list->title,
            'note' => $list->note,
            'area' => $details['area'] ?? '',
            'count' => (int) $list->voter_count,
            'centreId' => $list->voter_centre_id === null ? null : (int) $list->voter_centre_id,
            'centre' => $list->centre,
            'showUrl' => route('voter-slips.lists.show', $list->id),
            'editUrl' => route('voter-slips.lists.edit', $list->id),
            'deleteUrl' => route('voter-slips.lists.destroy', $list->id),
            'csvUrl' => route('voter-slips.lists.csv', $list->id),
            'fileUrl' => $list->original_name === null ? null : route('voter-slips.lists.file', $list->id),
            'makeUrl' => route('voter-slips.show', ['list' => $list->id]),
        ];
    }

    /**
     * One voter as the pages and the slips use it: decrypted. A value that cannot be decrypted (the application key
     * was changed) is shown empty, never as cipher text.
     *
     * @return array{id: int, serial: ?int, voter_no: string, name: string, father: string, mother: string, address: string, birth_date: string, area: string}
     */
    public static function open(object $row): array
    {
        $voter = ['id' => (int) $row->id, 'serial' => $row->serial === null ? null : (int) $row->serial, 'voter_no' => $row->voter_no];
        foreach (self::SECRET as $column) {
            $voter[$column] = self::decrypt($row->{$column});
        }
        $voter['area'] = $row->area;

        return $voter;
    }

    /**
     * The columns of a voter as they are written.
     *
     * @param  array<string, mixed>  $voter
     * @return array<string, mixed>
     */
    public static function sealed(array $voter): array
    {
        $row = [
            'serial' => ($voter['serial'] ?? null) === null || $voter['serial'] === '' ? null : (int) $voter['serial'],
            'voter_no' => $voter['voter_no'],
            'area' => (string) ($voter['area'] ?? ''),
        ];
        foreach (self::SECRET as $column) {
            $value = (string) ($voter[$column] ?? '');
            $row[$column] = $value === '' && $column !== 'name' ? null : Crypt::encryptString($value);
        }

        return $row;
    }

    /**
     * One voter as a browser sent it, tidied and checked, or null when a value cannot be kept. A national ID or a
     * phone number is never taken in, whatever field it arrives in.
     *
     * @return array<string, mixed>|null
     */
    public static function clean(mixed $voter): ?array
    {
        if (! is_array($voter)) {
            return null;
        }
        $clean = [];
        foreach (['serial', 'voter_no', 'birth_date', ...array_keys(self::LENGTHS)] as $key) {
            $value = $voter[$key] ?? '';
            if (! is_string($value) && ! is_int($value)) {
                return null;
            }
            $value = preg_replace('/[\x00-\x1F\x7F\s]+/u', ' ', (string) $value);
            if ($value === null) {
                return null;
            }
            $clean[$key] = trim($value);
        }
        $clean['voter_no'] = str_replace(' ', '', self::latinDigits($clean['voter_no']));
        $clean['serial'] = str_replace(' ', '', self::latinDigits($clean['serial']));

        if (preg_match('/\A[0-9]{4,20}\z/', $clean['voter_no']) !== 1 || in_array(strlen($clean['voter_no']), self::NID_LENGTHS, true)) {
            return null;
        }
        if ($clean['serial'] !== '' && preg_match('/\A[1-9][0-9]{0,5}\z/', $clean['serial']) !== 1) {
            return null;
        }
        foreach (self::LENGTHS as $key => $length) {
            if (mb_strlen($clean[$key]) > $length || self::hasLongNumber($clean[$key])) {
                return null;
            }
        }
        if ($clean['name'] === '' || ($clean['birth_date'] !== '' && ! self::isBirthDate($clean['birth_date']))) {
            return null;
        }

        return $clean;
    }

    /** A real day, written as year-month-day, that a living voter could have been born on. */
    public static function isBirthDate(string $day): bool
    {
        return preg_match('/\A([0-9]{4})-([0-9]{2})-([0-9]{2})\z/', $day, $part) === 1
            && checkdate((int) $part[2], (int) $part[3], (int) $part[1])
            && $day >= '1900-01-01' && $day <= VoterSlips::today();
    }

    /**
     * What the cover of a list says, with only the known keys kept.
     *
     * @return array<string, string>
     */
    public static function details(mixed $details): array
    {
        $kept = [];
        foreach (self::DETAILS as $key) {
            $value = is_array($details) ? ($details[$key] ?? '') : '';
            $kept[$key] = is_string($value) || is_int($value) ? mb_substr(trim((string) $value), 0, 100) : '';
        }

        return $kept;
    }

    /**
     * The voters of a list, opened one at a time in the order of their serial numbers.
     *
     * @return LazyCollection<int, array<string, mixed>>
     */
    public static function voters(int $tenantId, int $listId): LazyCollection
    {
        return DB::table('voters')->where('tenant_id', $tenantId)->where('voter_list_id', $listId)
            ->orderBy('serial')->orderBy('id')->cursor()->map(fn (object $row): array => self::open($row));
    }

    /**
     * Writes a new list with its voters and, when given, the file it was read from. A voter number seen twice is
     * kept once.
     *
     * @param  array{title: string, note: ?string, voter_centre_id: ?int, details: array<string, ?string>}  $list
     * @param  list<array<string, mixed>>  $voters
     */
    public static function create(int $tenantId, ?int $actorId, array $list, array $voters, ?UploadedFile $file = null): int
    {
        $voters = array_values(array_column($voters, null, 'voter_no'));
        $path = $file === null ? null : self::storeFile($tenantId, $file);
        try {
            return DB::transaction(function () use ($actorId, $file, $list, $path, $tenantId, $voters): int {
                $now = now();
                $id = DB::table('voter_lists')->insertGetId([
                    'tenant_id' => $tenantId,
                    'voter_centre_id' => $list['voter_centre_id'],
                    'title' => $list['title'],
                    'note' => $list['note'],
                    'details' => json_encode($list['details'], JSON_THROW_ON_ERROR),
                    'voter_count' => count($voters),
                    'original_path' => $path,
                    'original_name' => $file === null ? null : Str::limit($file->getClientOriginalName(), 180, ''),
                    'created_by' => $actorId,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
                foreach (array_chunk($voters, 500) as $chunk) {
                    DB::table('voters')->insert(array_map(
                        fn (array $voter): array => ['tenant_id' => $tenantId, 'voter_list_id' => $id, ...self::sealed($voter)],
                        $chunk,
                    ));
                }
                AuditLog::append(VoterSlips::IMPORTED, VoterSlips::DATASET, $tenantId, $tenantId, $actorId, ['list' => $id, 'rows' => count($voters)]);

                return $id;
            });
        } catch (\Throwable $error) {
            if ($path !== null) {
                Storage::disk(self::DISK)->delete($path);
            }

            throw $error;
        }
    }

    /** Deletes one list with its voters and its file, and writes down why. */
    public static function delete(int $tenantId, ?int $actorId, object $list, string $reason): void
    {
        DB::transaction(function () use ($actorId, $list, $reason, $tenantId): void {
            DB::table('voters')->where('tenant_id', $tenantId)->where('voter_list_id', $list->id)->delete();
            DB::table('voter_lists')->where('tenant_id', $tenantId)->where('id', $list->id)->delete();
            AuditLog::append(VoterSlips::WIPED, VoterSlips::DATASET, $tenantId, $tenantId, $actorId, ['list' => $list->id, 'rows' => (int) $list->voter_count, 'reason' => $reason]);
        });
        if ($list->original_path !== null) {
            Storage::disk(self::DISK)->delete($list->original_path);
        }
    }

    /**
     * FR-09-13: deletes the lists a shop may no longer keep. All of them once its authorization has ended or was
     * withdrawn, and otherwise each one that is older than the reviewer allowed. Gives how many were deleted.
     */
    public static function prune(int $tenantId): int
    {
        $lists = DB::table('voter_lists')->where('tenant_id', $tenantId)->get(['id', 'voter_count', 'original_path', 'created_at']);
        if ($lists->isEmpty()) {
            return 0;
        }
        $authorization = VoterSlips::authorization($tenantId);
        $ended = $authorization === null || in_array($authorization['state'], ['revoked', 'expired'], true);
        $today = VoterSlips::today();
        $deleted = 0;
        foreach ($lists as $list) {
            if ($ended) {
                self::delete($tenantId, null, $list, 'authorization_ended');
                $deleted++;
            } elseif (self::keptUntil($authorization, $list->created_at) < $today) {
                self::delete($tenantId, null, $list, 'expired');
                $deleted++;
            }
        }

        return $deleted;
    }

    /**
     * The last day a list loaded at `$loadedAt` may be kept: the sooner of the days the reviewer allowed and the
     * end of the authorization. The shop is never asked for a date.
     *
     * @param  array{valid_to: ?string, retention_days: ?int}  $authorization
     */
    public static function keptUntil(array $authorization, string $loadedAt): string
    {
        $byDays = CarbonImmutable::parse($loadedAt)->setTimezone(VoterSlips::TIMEZONE)->addDays((int) $authorization['retention_days'])->format('Y-m-d');

        return min($byDays, (string) $authorization['valid_to']);
    }

    /** Keeps the count on a list right after a voter was added or removed. */
    public static function recount(int $tenantId, int $listId): void
    {
        DB::table('voter_lists')->where('tenant_id', $tenantId)->where('id', $listId)->update([
            'voter_count' => DB::table('voters')->where('tenant_id', $tenantId)->where('voter_list_id', $listId)->count(),
            'updated_at' => now(),
        ]);
    }

    /** True when the name, number, serial or address of a voter holds the words searched for. */
    public static function matches(array $voter, string $term): bool
    {
        if ($term === '') {
            return true;
        }
        $digits = self::latinDigits($term);
        if (ctype_digit($digits)) {
            return str_starts_with($voter['voter_no'], $digits) || (string) $voter['serial'] === $digits;
        }

        return mb_stripos($voter['name'], $term) !== false || mb_stripos($voter['address'], $term) !== false;
    }

    public static function latinDigits(string $text): string
    {
        return str_replace(mb_str_split('০১২৩৪৫৬৭৮৯'), str_split('0123456789'), $text);
    }

    /** True when a text holds ten or more digits in a row, as a national ID or a phone number does. Neither is kept. */
    public static function hasLongNumber(string $text): bool
    {
        return preg_match('/[0-9](?:[ -]?[0-9]){9}/', self::latinDigits($text)) === 1;
    }

    /** Sends the file a list came from, decrypted a piece at a time. */
    public static function streamFile(string $path): void
    {
        $handle = Storage::disk(self::DISK)->readStream($path);
        abort_if($handle === null, 404);
        while (($line = fgets($handle)) !== false) {
            echo Crypt::decryptString(rtrim($line, "\n"));
        }
        fclose($handle);
    }

    public static function hasFile(string $path): bool
    {
        return Storage::disk(self::DISK)->exists($path);
    }

    /** Encrypted a piece at a time, so a big file does not have to fit in memory twice. One piece is one line. */
    /** Where the files a shop's lists came from are kept. */
    public static function folder(int $tenantId): string
    {
        return 'voter-lists/'.$tenantId;
    }

    private static function storeFile(int $tenantId, UploadedFile $file): string
    {
        $path = self::folder($tenantId).'/'.Str::uuid().'.bin';
        $disk = Storage::disk(self::DISK);
        $source = fopen($file->getRealPath(), 'rb');
        $sealed = tmpfile();
        while (! feof($source)) {
            $piece = fread($source, self::CHUNK);
            if ($piece !== false && $piece !== '') {
                fwrite($sealed, Crypt::encryptString($piece)."\n");
            }
        }
        fclose($source);
        rewind($sealed);
        $disk->writeStream($path, $sealed);
        if (is_resource($sealed)) {
            fclose($sealed);
        }

        return $path;
    }

    private static function decrypt(?string $value): string
    {
        if ($value === null || $value === '') {
            return '';
        }
        try {
            return Crypt::decryptString($value);
        } catch (DecryptException) {
            return '';
        }
    }
}
