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

    public static function matching(Builder $query, string $term): Builder
    {
        $phone = self::normalizePhone($term);
        $pattern = strtr($term, ['!' => '!!', '%' => '!%', '_' => '!_']).'%';

        return $query->where(function (Builder $scope) use ($pattern, $phone): void {
            $scope->whereRaw("name LIKE ? ESCAPE '!'", [$pattern]);
            if (self::isInternationalPhone($phone)) {
                $scope->orWhere('phone', $phone);
            }
        });
    }

    public static function consents(object $workspace, int $id): Builder
    {
        return DB::table('consent_records')->where('tenant_id', $workspace->tenant_id)->where('customer_id', $id)
            ->where('purpose', self::PURPOSE)->orderByDesc('occurred_at')->orderByDesc('id');
    }

    public static function normalizePhone(string $phone): string
    {
        $digits = str_replace(mb_str_split('০১২৩৪৫৬৭৮৯'), str_split('0123456789'), trim($phone));
        $digits = str_replace([' ', '-', '(', ')', '.'], '', $digits);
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

    /** @param array{name: string, phone: ?string, email: ?string, address: ?string} $profile */
    public static function save(object $workspace, int $actor, array $profile, ?int $id, ?string $revision): int
    {
        return DB::transaction(function () use ($workspace, $actor, $profile, $id, $revision): int {
            $now = now();
            if ($id === null) {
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
            $query->update([...$profile, 'updated_at' => $now]);
            self::audit('customer.updated', $workspace, $actor, $id);

            return $id;
        });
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
