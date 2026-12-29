<?php

namespace App;

use Closure;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/**
 * M09: the candidates a shop prints slips for, typed once and used again. The pictures are black-and-white data
 * URLs made by the browser and kept encrypted.
 */
final class VoterCandidates
{
    public const ROLES = ['chairman', 'member', 'reserved', 'mayor', 'councillor'];

    /** Posts elected by a whole union or town, so no ward is asked for. */
    public const ROLES_WITHOUT_WARD = ['chairman', 'mayor'];

    public const PICTURES = ['photo', 'symbol', 'poster'];

    /** The most characters of one picture as it is sent. */
    public const PICTURE_LIMIT = 1_500_000;

    /** The text columns a candidate has, in the order they are written. */
    public const WORDS = ['name', 'role', 'union_name', 'ward', 'symbol_name', 'phone', 'address', 'heading', 'call_line', 'vote_date', 'note'];

    /**
     * The checks on what is typed for a candidate, used by the form and by a restored backup.
     *
     * @return array<string, list<mixed>>
     */
    public static function rules(): array
    {
        $picture = ['sometimes', 'nullable', function (string $attribute, mixed $value, Closure $fail): void {
            if (! self::isPicture($value)) {
                $fail(__('voter_slips.picture'));
            }
        }];

        return [
            'name' => ['required', 'string', 'max:'.VoterSlips::CANDIDATE_NAME_LIMIT],
            'role' => ['required', 'string', Rule::in(self::ROLES)],
            'union_name' => ['nullable', 'string', 'max:60'],
            'ward' => ['nullable', 'required_unless:role,'.implode(',', self::ROLES_WITHOUT_WARD), 'string', 'max:40'],
            'symbol_name' => ['nullable', 'string', 'max:30'],
            'phone' => ['nullable', 'string', 'max:20', 'regex:/\A\+?[0-9][0-9 ()-]{4,19}\z/'],
            'address' => ['nullable', 'string', 'max:200'],
            'heading' => ['nullable', 'string', 'max:80'],
            'call_line' => ['nullable', 'string', 'max:70'],
            'vote_date' => ['nullable', 'date_format:Y-m-d'],
            'note' => ['nullable', 'string', 'max:500'],
            'photo' => $picture,
            'symbol' => $picture,
            'poster' => $picture,
        ];
    }

    public static function find(int $tenantId, int $candidateId): object
    {
        $candidate = DB::table('voter_candidates')->where('tenant_id', $tenantId)->where('id', $candidateId)->first();
        abort_if($candidate === null, 404);

        return $candidate;
    }

    /**
     * A candidate as the pages use it, without the pictures: only whether each one is there.
     *
     * @return array<string, mixed>
     */
    public static function describe(object $candidate): array
    {
        $described = ['id' => (int) $candidate->id];
        foreach (self::WORDS as $column) {
            $described[$column] = $candidate->{$column} ?? '';
        }
        foreach (self::PICTURES as $kind) {
            $described['has_'.$kind] = $candidate->{$kind} !== null;
        }

        return $described;
    }

    /** @return array{photo: string, symbol: string, poster: string} */
    public static function pictures(object $candidate): array
    {
        $pictures = [];
        foreach (self::PICTURES as $kind) {
            try {
                $pictures[$kind] = $candidate->{$kind} === null ? '' : Crypt::decryptString($candidate->{$kind});
            } catch (DecryptException) {
                $pictures[$kind] = '';
            }
        }

        return $pictures;
    }

    /** True for a PNG or JPEG data URL of an allowed size. */
    public static function isPicture(mixed $value): bool
    {
        return is_string($value) && strlen($value) <= self::PICTURE_LIMIT
            && preg_match('/\Adata:image\/(?:png|jpeg);base64,[A-Za-z0-9+\/]++={0,2}\z/', $value) === 1;
    }

    /**
     * Adds a candidate or changes one. A picture left out of the data stays as it is; an empty one is removed.
     *
     * @param  array<string, mixed>  $data
     */
    public static function save(int $tenantId, ?int $candidateId, array $data): int
    {
        $row = ['updated_at' => now()];
        foreach (self::WORDS as $column) {
            $row[$column] = ($data[$column] ?? '') === '' ? null : $data[$column];
        }
        if (in_array($row['role'], self::ROLES_WITHOUT_WARD, true)) {
            $row['ward'] = null;
        }
        foreach (self::PICTURES as $kind) {
            if (array_key_exists($kind, $data)) {
                $row[$kind] = ($data[$kind] ?? '') === '' ? null : Crypt::encryptString($data[$kind]);
            }
        }

        if ($candidateId === null) {
            return DB::table('voter_candidates')->insertGetId([...$row, 'tenant_id' => $tenantId, 'created_at' => now()]);
        }
        DB::table('voter_candidates')->where('tenant_id', $tenantId)->where('id', $candidateId)->update($row);

        return $candidateId;
    }

    /** Removes a candidate. What was made for them stays in the history under their name. */
    public static function delete(int $tenantId, int $candidateId): void
    {
        DB::transaction(function () use ($candidateId, $tenantId): void {
            DB::table('voter_slip_runs')->where('tenant_id', $tenantId)->where('voter_candidate_id', $candidateId)->update(['voter_candidate_id' => null]);
            DB::table('voter_candidates')->where('tenant_id', $tenantId)->where('id', $candidateId)->delete();
        });
    }
}
