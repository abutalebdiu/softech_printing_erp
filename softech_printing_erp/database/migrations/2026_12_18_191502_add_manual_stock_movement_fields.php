<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $sqlite = DB::connection()->getDriverName() === 'sqlite';
        Schema::table('stock_movements', function (Blueprint $table) use ($sqlite): void {
            $table->string('reason', 255)->nullable();
            if ($sqlite) {
                $table->string('balance_before', 23)->nullable();
            } else {
                $table->decimal('balance_before', 21, 3)->nullable();
            }
        });
    }

    public function down(): void
    {
        if (DB::table('stock_movements')->whereNotNull('balance_before')->exists()) {
            throw new RuntimeException('Manual stock movements exist. Rolling back would remove their reconciliation history.');
        }

        Schema::table('stock_movements', function (Blueprint $table): void {
            $table->dropColumn(['reason', 'balance_before']);
        });
    }
};
