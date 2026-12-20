<?php

namespace App;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class AuditLog
{
    /** @param array<string, mixed> $changes */
    public static function append(string $eventCode, string $subjectType, int $subjectId, ?int $tenantId, ?int $actorId, array $changes): void
    {
        DB::table('audit_logs')->insert([
            'tenant_id' => $tenantId,
            'user_id' => $actorId,
            'event_code' => $eventCode,
            'subject_type' => $subjectType,
            'subject_ref' => (string) $subjectId,
            'request_id' => Str::uuid()->toString(),
            'changes' => json_encode($changes, JSON_THROW_ON_ERROR),
            'created_at' => now(),
        ]);
    }
}
