<?php

namespace App;

use Closure;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Throwable;

final class FileTransfers
{
    public const MAX_FILES = 5;

    public const MAX_MIB = 20;

    public const LINK_MINUTES = 30;

    /** Short enough to read off the shop's screen and remember. The wrong tries allowed are kept low to match. */
    public const PIN_DIGITS = 4;

    public const RETENTION_HOURS = 24;

    public const MIMES = [
        'application/pdf' => ['pdf'],
        'image/jpeg' => ['jpg', 'jpeg'],
        'image/png' => ['png'],
        'image/webp' => ['webp'],
    ];

    public const PRIVATE_HEADERS = [
        'Cache-Control' => 'private, no-store',
        'Referrer-Policy' => 'no-referrer',
        'X-Content-Type-Options' => 'nosniff',
        'X-Robots-Tag' => 'noindex, nofollow, noarchive',
    ];

    /**
     * What this server takes, in MiB: for one file, and for one send with all its files together. PHP's own upload
     * limits can be lower than the app's, and a send above them fails before the app can say why.
     *
     * @return array{file: int, total: int}
     */
    public static function limits(?string $uploadMax = null, ?string $postMax = null): array
    {
        $upload = ini_parse_quantity($uploadMax ?? (string) ini_get('upload_max_filesize'));
        $post = ini_parse_quantity($postMax ?? (string) ini_get('post_max_size'));
        $file = $upload > 0 ? min(self::MAX_MIB, intdiv($upload, 1_048_576)) : self::MAX_MIB;
        $total = self::MAX_FILES * $file;
        if ($post > 0) {
            // One MiB of the request is left for the other fields and the multipart wrapping.
            $total = min($total, max(0, intdiv($post, 1_048_576) - 1));
        }

        return ['file' => min($file, $total), 'total' => $total];
    }

    public static function workspace(Request $request): object
    {
        $workspace = WorkspaceAccess::selected($request);
        abort_if($workspace === null, 404);
        abort_unless(
            TenantRoles::canUseDocumentTools($request->user(), $workspace->tenant_id)
            && SubscriptionAccess::hasModule(SubscriptionAccess::effective($workspace->tenant_id), 'M11'),
            403,
        );

        return $workspace;
    }

    public static function sessions(object $workspace): Builder
    {
        return DB::table('upload_sessions')
            ->where('tenant_id', $workspace->tenant_id)->where('branch_id', $workspace->branch_id);
    }

    public static function inbox(object $workspace): Builder
    {
        return DB::table('files')->join('upload_sessions', function (JoinClause $join): void {
            $join->on('upload_sessions.id', '=', 'files.upload_session_id')
                ->on('upload_sessions.tenant_id', '=', 'files.tenant_id');
        })->where('files.tenant_id', $workspace->tenant_id)->where('upload_sessions.branch_id', $workspace->branch_id)
            // Files taken while no scan was required are not handed out once one is required again.
            ->whereIn('files.scan_status', UploadMalwareScanner::required() ? ['clean'] : ['clean', 'unscanned'])
            ->where('files.expires_at', '>', now())->whereNull('files.deleted_at');
    }

    /** @return array{name_bn: string, name_en: ?string, branch_bn: string, branch_en: ?string} */
    public static function shop(object $context): array
    {
        return [
            'name_bn' => $context->name_bn,
            'name_en' => $context->name_en,
            'branch_bn' => $context->branch_bn,
            'branch_en' => $context->branch_en,
        ];
    }

    /** @return array{id: int, url: string, pin: string, expiresAt: string} */
    public static function issue(object $workspace, int $actor): array
    {
        $token = Str::random(48);
        $pin = str_pad((string) random_int(0, (10 ** self::PIN_DIGITS) - 1), self::PIN_DIGITS, '0', STR_PAD_LEFT);
        $now = now();
        $expires = $now->copy()->addMinutes(self::LINK_MINUTES);

        return DB::transaction(function () use ($workspace, $actor, $token, $pin, $now, $expires): array {
            $id = DB::table('upload_sessions')->insertGetId([
                'tenant_id' => $workspace->tenant_id,
                'branch_id' => $workspace->branch_id,
                'token_hash' => hash('sha256', $token),
                'pin_hash' => Hash::make($pin),
                'expires_at' => $expires,
                'max_files' => self::MAX_FILES,
                'state' => 'active',
                'created_at' => $now,
                'updated_at' => $now,
            ]);
            AuditLog::append('transfer.issued', 'upload_session', $id, $workspace->tenant_id, $actor, [
                'branch_id' => $workspace->branch_id,
            ]);

            return [
                'id' => $id,
                'url' => URL::temporarySignedRoute('transfer.public.show', $expires, ['token' => $token]),
                'pin' => $pin,
                'expiresAt' => $expires->toIso8601String(),
            ];
        });
    }

    public static function revoke(object $workspace, int $sessionId, int $actor): void
    {
        DB::transaction(function () use ($workspace, $sessionId, $actor): void {
            $query = self::sessions($workspace)->where('id', $sessionId);
            $session = (clone $query)->lockForUpdate()->first();
            abort_if($session === null, 404);
            if ($session->state === 'active' && now()->lt($session->expires_at)) {
                $query->update(['state' => 'revoked', 'updated_at' => now()]);
                AuditLog::append('transfer.revoked', 'upload_session', $sessionId, $workspace->tenant_id, $actor, [
                    'branch_id' => $workspace->branch_id,
                ]);
            }
        });
    }

    public static function intake(string $token): ?object
    {
        $session = DB::table('upload_sessions')->join('branches', function (JoinClause $join): void {
            $join->on('branches.id', '=', 'upload_sessions.branch_id')->on('branches.tenant_id', '=', 'upload_sessions.tenant_id');
        })->join('tenants', 'tenants.id', '=', 'upload_sessions.tenant_id')
            ->where('upload_sessions.token_hash', hash('sha256', $token))
            ->where('upload_sessions.state', 'active')->where('upload_sessions.expires_at', '>', now())
            ->where('tenants.status', 'active')->where('branches.status', 'active')->whereNull('branches.archived_at')
            ->first(['upload_sessions.*', 'tenants.name_bn', 'tenants.name_en', 'branches.name_bn as branch_bn', 'branches.name_en as branch_en']);

        return $session !== null && SubscriptionAccess::hasModule(SubscriptionAccess::effective($session->tenant_id), 'M11')
            ? $session
            : null;
    }

    public static function received(object $session): Builder
    {
        return DB::table('files')->where('tenant_id', $session->tenant_id)->where('upload_session_id', $session->id);
    }

    public static function duplicate(object $session, string $batch): bool
    {
        return self::received($session)->where('metadata->batch', $batch)->exists();
    }

    /**
     * Keeps files that have passed every check, for a temporary link and for the counter QR alike.
     *
     * @param  Closure(): ?object  $recheck  the session, looked up again once it is locked; null when it takes no more
     * @param  list<UploadedFile>  $documents
     * @param  array<string, string>  $details  kept with each file beside the batch
     * @param  (Closure(list<array{id: int, mime: string}>): void)|null  $then  run with the saved files, before they are committed
     */
    public static function save(object $session, Closure $recheck, string $batch, array $documents, array $details = [], ?Closure $then = null): void
    {
        $paths = [];
        $disk = Storage::disk('transfer');

        try {
            DB::transaction(function () use ($session, $recheck, $batch, $documents, $details, $then, $disk, &$paths): void {
                DB::table('upload_sessions')->where('id', $session->id)->lockForUpdate()->first();
                $current = $recheck();
                abort_if($current === null, 410);
                if (self::duplicate($current, $batch)) {
                    return;
                }
                self::checkCapacity($current, count($documents));

                $now = now();
                $expires = $now->copy()->addHours(self::RETENTION_HOURS);
                $directory = self::directory($current);
                $saved = [];
                foreach ($documents as $document) {
                    $mime = $document->getMimeType();
                    $extension = self::MIMES[$mime][0];
                    $name = Str::random(40).'.'.$extension;
                    $path = $directory.'/'.$name;
                    $paths[] = $path;
                    $hash = hash_file('sha256', $document->getPathname());
                    if ($hash === false || $disk->putFileAs($directory, $document, $name) !== $path) {
                        throw new RuntimeException('Could not save the transfer file.');
                    }
                    $id = DB::table('files')->insertGetId([
                        'tenant_id' => $current->tenant_id,
                        'upload_session_id' => $current->id,
                        'storage_key' => $path,
                        'original_name' => self::safeName($document, $extension),
                        'mime' => $mime,
                        'size_bytes' => $document->getSize(),
                        'sha256' => $hash,
                        'scan_status' => UploadMalwareScanner::required() ? 'clean' : 'unscanned',
                        'sensitivity' => 'private',
                        'expires_at' => $expires,
                        'metadata' => json_encode(['batch' => $batch, ...$details], JSON_THROW_ON_ERROR),
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);
                    $saved[] = ['id' => $id, 'mime' => $mime];
                }
                if ($then !== null) {
                    $then($saved);
                }
                AuditLog::append('transfer.received', 'upload_session', $current->id, $current->tenant_id, null, [
                    'branch_id' => $current->branch_id,
                    'count' => count($documents),
                    ...($current->counter_date === null ? [] : ['counter' => true]),
                ]);
            });
        } catch (Throwable $exception) {
            if ($paths !== []) {
                try {
                    $registered = DB::table('files')->whereIn('storage_key', $paths)->pluck('storage_key')->all();
                    $disk->delete(array_values(array_diff($paths, $registered)));
                } catch (Throwable $cleanupError) {
                    report($cleanupError);
                }
            }
            throw $exception;
        }
    }

    public static function checkCapacity(object $session, int $count): void
    {
        if (self::received($session)->count() + $count > $session->max_files) {
            throw ValidationException::withMessages(['documents' => __($session->counter_date === null ? 'transfer.capacity' : 'transfer.counter_full')]);
        }
    }

    public static function directory(object $session): string
    {
        return $session->tenant_id.'/'.$session->id;
    }

    /** Keep the displayed name readable and assign its extension from the verified MIME type. */
    private static function safeName(UploadedFile $upload, string $extension): string
    {
        $base = pathinfo(str_replace('\\', '/', $upload->getClientOriginalName()), PATHINFO_FILENAME);
        $base = trim(preg_replace('/[\p{C}<>:%"\/\\\\|?*]+/u', '_', $base) ?? '', ' .');

        return ($base === '' ? 'file' : mb_substr($base, 0, 170)).'.'.$extension;
    }
}
