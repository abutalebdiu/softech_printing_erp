<?php

namespace App;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** A shop's saved memo and bill book designs. Every query is kept to the shop's own rows. */
final class MemoDesigns
{
    public const LIMIT = 200;

    /** @return list<array{id: int, name: string, design: array<string, mixed>}> */
    public static function list(int $tenantId): array
    {
        return DB::table('memo_designs')->where('tenant_id', $tenantId)->orderBy('name')->limit(self::LIMIT)->get(['id', 'name', 'design'])
            ->map(fn (object $row): array => ['id' => (int) $row->id, 'name' => $row->name, 'design' => json_decode($row->design, true, 16, JSON_THROW_ON_ERROR)])
            ->all();
    }

    /**
     * A design saved under a name the shop already uses replaces it.
     *
     * @param  array<string, mixed>  $design
     */
    public static function save(object $workspace, User $actor, string $name, array $design): void
    {
        $tenant = (int) $workspace->tenant_id;

        DB::transaction(function () use ($tenant, $actor, $name, $design): void {
            // One save at a time per shop, so the limit and the name are judged on what is really there.
            DB::table('tenants')->where('id', $tenant)->lockForUpdate()->first(['id']);
            $content = ['design' => json_encode($design, JSON_THROW_ON_ERROR), 'updated_at' => now()];
            $id = DB::table('memo_designs')->where('tenant_id', $tenant)->where('name', $name)->value('id');
            if ($id === null) {
                if (DB::table('memo_designs')->where('tenant_id', $tenant)->count() >= self::LIMIT) {
                    throw ValidationException::withMessages(['name' => __('memo.limit', ['limit' => self::LIMIT])]);
                }
                $id = DB::table('memo_designs')->insertGetId([...$content, 'tenant_id' => $tenant, 'name' => $name, 'created_at' => now()]);
            } else {
                DB::table('memo_designs')->where('tenant_id', $tenant)->where('id', $id)->update($content);
            }
            AuditLog::append('memo_design.saved', 'memo_designs', (int) $id, $tenant, $actor->getKey(), ['name' => $name]);
        }, 3);
    }

    public static function delete(object $workspace, User $actor, int $id): void
    {
        $tenant = (int) $workspace->tenant_id;

        DB::transaction(function () use ($tenant, $actor, $id): void {
            $design = DB::table('memo_designs')->where('tenant_id', $tenant)->where('id', $id)->lockForUpdate()->first(['name']);
            abort_if($design === null, 404);
            DB::table('memo_designs')->where('tenant_id', $tenant)->where('id', $id)->delete();
            AuditLog::append('memo_design.deleted', 'memo_designs', $id, $tenant, $actor->getKey(), ['name' => $design->name]);
        }, 3);
    }
}
