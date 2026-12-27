<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A transaction reference is unique within one shop. Across shops it is not: each shop has its own wallet and bank
     * account, and a shared rule let one shop's entry block another's, which also told them the reference was in use.
     */
    public function up(): void
    {
        Schema::table('payments', function (Blueprint $table): void {
            $table->unique(['tenant_id', 'provider', 'external_ref'], 'payments_shop_reference_unique');
        });
        Schema::table('payments', function (Blueprint $table): void {
            $table->dropUnique(['provider', 'external_ref']);
        });
    }

    public function down(): void
    {
        // The grouped columns are named: MySQL's only_full_group_by refuses `select *` here, even inside EXISTS.
        $shared = DB::table('payments')->select('provider', 'external_ref')->whereNotNull('external_ref')
            ->groupBy('provider', 'external_ref')->havingRaw('COUNT(*) > 1')->exists();
        if ($shared) {
            throw new RuntimeException('Two shops have recorded the same transaction reference. Rolling back would need one of them removed.');
        }

        Schema::table('payments', function (Blueprint $table): void {
            $table->unique(['provider', 'external_ref']);
        });
        Schema::table('payments', function (Blueprint $table): void {
            $table->dropUnique('payments_shop_reference_unique');
        });
    }
};
