<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    private const NAMES = ['shop.branches.view', 'shop.branches.edit'];

    /**
     * Run the migrations.
     */
    public function up(): void
    {
        DB::transaction(function (): void {
            $now = now();
            DB::table('permissions')->insertOrIgnore(array_map(fn (string $name): array => [
                'name' => $name, 'guard_name' => 'web', 'created_at' => $now, 'updated_at' => $now,
            ], self::NAMES));
            DB::table('role_has_permissions')->insertOrIgnoreUsing(['role_id', 'permission_id'],
                DB::table('roles')->crossJoin('permissions')->whereNotNull('roles.tenant_id')
                    ->where('roles.name', 'manager')->where('roles.guard_name', 'web')->where('permissions.guard_name', 'web')
                    ->whereIn('permissions.name', self::NAMES)->select('roles.id', 'permissions.id'));
        });
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        DB::table('permissions')->where('guard_name', 'web')->whereIn('name', self::NAMES)->delete();
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }
};
