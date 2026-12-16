<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        $usesSqlite = DB::connection()->getDriverName() === 'sqlite';
        $primaryKey = $usesSqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY';
        $mysqlIndexes = $usesSqlite ? '' : <<<'SQL'
            , INDEX memberships_user_id_status_index (user_id, status)
            , INDEX memberships_tenant_id_branch_id_index (tenant_id, branch_id)
            SQL;
        $tableOptions = $usesSqlite ? '' : 'ENGINE=InnoDB';

        // Both engines must enforce the same CHECK at table creation. MySQL's default FK actions restrict changes.
        $createTable = <<<SQL
            CREATE TABLE memberships (
                id {$primaryKey},
                tenant_id BIGINT UNSIGNED NOT NULL,
                user_id BIGINT UNSIGNED NOT NULL,
                branch_id BIGINT UNSIGNED NULL,
                all_branches BOOLEAN NOT NULL DEFAULT FALSE,
                status VARCHAR(24) NOT NULL DEFAULT 'invited',
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL,
                CONSTRAINT memberships_tenant_id_id_unique UNIQUE (tenant_id, id),
                CONSTRAINT memberships_tenant_id_user_id_unique UNIQUE (tenant_id, user_id),
                CONSTRAINT memberships_tenant_id_foreign FOREIGN KEY (tenant_id) REFERENCES tenants (id),
                CONSTRAINT memberships_user_id_foreign FOREIGN KEY (user_id) REFERENCES users (id),
                CONSTRAINT memberships_tenant_id_branch_id_foreign
                    FOREIGN KEY (tenant_id, branch_id) REFERENCES branches (tenant_id, id),
                CONSTRAINT memberships_branch_scope_check CHECK (
                    (all_branches = 0 AND branch_id IS NOT NULL)
                    OR (all_branches = 1 AND branch_id IS NULL)
                )
                {$mysqlIndexes}
            ) {$tableOptions}
            SQL;

        if ($usesSqlite) {
            DB::transaction(function () use ($createTable): void {
                DB::statement($createTable);

                Schema::table('memberships', function (Blueprint $table) {
                    $table->index(['user_id', 'status']);
                    $table->index(['tenant_id', 'branch_id']);
                });
            });

            return;
        }

        DB::statement($createTable);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('memberships');
    }
};
