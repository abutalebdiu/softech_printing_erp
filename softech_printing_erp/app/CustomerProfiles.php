<?php

namespace App;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CustomerProfiles
{
    public const PURPOSE = 'job_contact';

    public const POLICY_VERSION = 'job-contact-v1';

    public const PHONE_PATTERN = '/\A\+[1-9][0-9]{7,14}\z/';

    public static function query(object $workspace): Builder
    {
        return DB::table('customers')->where('tenant_id', $workspace->tenant_id);
    }

    /**
     * Customers whose name has the term anywhere in it, whose phone is the term, or whose phone ends with it (four
     * digits or more).
     *
     * @param  bool  $maskedPhones  the person sees only the last four digits, so only those four can be searched by;
     *                              a longer ending would let the hidden digits be worked out one at a time
     */
    public static function matching(Builder $query, string $term, bool $maskedPhones = false): Builder
    {
        $phone = self::normalizePhone($term);
        $pattern = '%'.strtr($term, ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
        // Not the normalised number: that reads a leading "00" as a country prefix, and an ending may be "0045".
        $digits = self::digits($term);
        $ending = preg_match('/\A[0-9]{4,}\z/', $digits) === 1 && (! $maskedPhones || strlen($digits) === 4);

        return $query->where(function (Builder $scope) use ($pattern, $phone, $digits, $ending): void {
            $scope->whereRaw("name LIKE ? ESCAPE '!'", [$pattern]);
            if (self::isInternationalPhone($phone)) {
                $scope->orWhere('phone', $phone);
            }
            if ($ending) {
                $scope->orWhere('phone', 'like', '%'.$digits);
            }
        });
    }

    public static function consents(object $workspace, int $id): Builder
    {
        return DB::table('consent_records')->where('tenant_id', $workspace->tenant_id)->where('customer_id', $id)
            ->where('purpose', self::PURPOSE)->orderByDesc('occurred_at')->orderByDesc('id');
    }

    /** The term with Bangla digits written as ASCII and the usual phone punctuation taken out. */
    private static function digits(string $value): string
    {
        $value = str_replace(mb_str_split('০১২৩৪৫৬৭৮৯'), str_split('0123456789'), trim($value));

        return str_replace([' ', '-', '(', ')', '.'], '', $value);
    }

    public static function normalizePhone(string $phone): string
    {
        $digits = self::digits($phone);
        if (preg_match('/\A01[0-9]{9}\z/', $digits)) {
            return '+88'.$digits;
        }
        if (preg_match('/\A8801[0-9]{9}\z/', $digits)) {
            return '+'.$digits;
        }

        return str_starts_with($digits, '00') ? '+'.substr($digits, 2) : $digits;
    }

    public static function isInternationalPhone(string $phone): bool
    {
        return preg_match(self::PHONE_PATTERN, $phone) === 1;
    }

    public static function revision(object $customer): string
    {
        return hash('sha256', json_encode([$customer->name, $customer->phone, $customer->email, $customer->address,
            $customer->archived_at, $customer->updated_at], JSON_THROW_ON_ERROR));
    }

    /**
     * @param  array{name: string, phone: ?string, email: ?string, address: ?string}  $profile
     * @param  bool  $sharedPhone  the person has seen that another profile has this number, and saves it anyway
     */
    public static function save(object $workspace, int $actor, array $profile, ?int $id, ?string $revision, bool $sharedPhone = false): int
    {
        return DB::transaction(function () use ($workspace, $actor, $profile, $id, $revision, $sharedPhone): int {
            $now = now();
            if ($id === null) {
                if (! $sharedPhone) {
                    self::warnOfSamePhone($workspace, $profile['phone'], null);
                }
                $id = DB::table('customers')->insertGetId([
                    ...$profile,
                    'tenant_id' => $workspace->tenant_id,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
                self::audit('customer.created', $workspace, $actor, $id);

                return $id;
            }
            $query = self::query($workspace)->where('id', $id)->whereNull('archived_at');
            $customer = (clone $query)->lockForUpdate()->firstOrFail();
            if (Arr::only((array) $customer, array_keys($profile)) === $profile) {
                return $id;
            }
            if (! hash_equals(self::revision($customer), $revision ?? '')) {
                throw ValidationException::withMessages(['revision' => __('customers.profile_conflict')]);
            }
            if (! $sharedPhone && $profile['phone'] !== $customer->phone) {
                self::warnOfSamePhone($workspace, $profile['phone'], $id);
            }
            $query->update([...$profile, 'updated_at' => $now]);
            self::audit('customer.updated', $workspace, $actor, $id);

            return $id;
        });
    }

    /**
     * A second profile for the same person splits what they owe between two places. A family may share a number, so
     * this warns once and names the profile that has it; it does not forbid.
     */
    private static function warnOfSamePhone(object $workspace, ?string $phone, ?int $except): void
    {
        $other = self::samePhone($workspace, $phone, $except);
        if ($other !== null) {
            throw ValidationException::withMessages([
                'phone' => __('customers.duplicate_phone', ['name' => $other->name]),
                'duplicate' => route('customers.edit', $other->id),
            ]);
        }
    }

    /** Another profile of the shop with this number, one in use before an archived one. */
    public static function samePhone(object $workspace, ?string $phone, ?int $except = null): ?object
    {
        if ($phone === null) {
            return null;
        }

        return self::query($workspace)->where('phone', $phone)->when($except !== null, fn (Builder $query) => $query->where('id', '!=', $except))
            ->orderByRaw('archived_at IS NOT NULL')->orderBy('id')->first(['id', 'name', 'phone', 'archived_at']);
    }

    public static function recordConsent(object $workspace, int $actor, int $id, bool $decision, int $previous): void
    {
        DB::transaction(function () use ($workspace, $actor, $id, $decision, $previous): void {
            $customer = self::query($workspace)->where('id', $id)->lockForUpdate()->firstOrFail();
            abort_if($decision && $customer->archived_at !== null, 404);
            $latest = self::consents($workspace, $id)->first();
            if ($latest !== null && (bool) $latest->decision === $decision && $latest->policy_version === self::POLICY_VERSION) {
                return;
            }
            if ((int) ($latest->id ?? 0) !== $previous) {
                throw ValidationException::withMessages(['decision' => __('customers.consent_conflict')]);
            }
            DB::table('consent_records')->insert([
                'tenant_id' => $workspace->tenant_id,
                'customer_id' => $id,
                'purpose' => self::PURPOSE,
                'decision' => $decision,
                'policy_version' => self::POLICY_VERSION,
                'occurred_at' => now(),
                'actor_user_id' => $actor,
            ]);
            self::audit('customer.consent_recorded', $workspace, $actor, $id, [
                'purpose' => self::PURPOSE,
                'decision' => $decision,
            ]);
        });
    }

    public static function archive(object $workspace, int $actor, int $id, bool $archive): void
    {
        DB::transaction(function () use ($workspace, $actor, $id, $archive): void {
            $query = self::query($workspace)->where('id', $id);
            $customer = (clone $query)->lockForUpdate()->firstOrFail();
            if (($customer->archived_at !== null) === $archive) {
                return;
            }
            $query->update(['archived_at' => $archive ? now() : null, 'updated_at' => now()]);
            self::audit($archive ? 'customer.archived' : 'customer.restored', $workspace, $actor, $id);
        });
    }

    /** @param array<string, mixed> $details */
    private static function audit(string $event, object $workspace, int $actor, int $id, array $details = []): void
    {
        AuditLog::append($event, 'customer', $id, $workspace->tenant_id, $actor, ['branch_id' => $workspace->branch_id, ...$details]);
    }
}
