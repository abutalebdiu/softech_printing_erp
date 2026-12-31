<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * What one unit of a service costs the shop to make, for the profit per service. A bill line keeps the cost of the
     * day it was billed, so a later change of cost does not rewrite what was earned before.
     */
    public function up(): void
    {
        $sqlite = DB::connection()->getDriverName() === 'sqlite';

        Schema::table('services', function (Blueprint $table) use ($sqlite): void {
            $sqlite ? $table->string('unit_cost', 19)->nullable() : $table->decimal('unit_cost', 18, 2)->nullable();
        });
        Schema::table('invoice_items', function (Blueprint $table) use ($sqlite): void {
            $sqlite ? $table->string('unit_cost_snapshot', 19)->nullable() : $table->decimal('unit_cost_snapshot', 18, 2)->nullable();
        });
    }

    public function down(): void
    {
        if (DB::table('services')->whereNotNull('unit_cost')->exists() || DB::table('invoice_items')->whereNotNull('unit_cost_snapshot')->exists()) {
            throw new RuntimeException('Service costs exist. Rolling back would remove them from the shops\' profit figures.');
        }

        Schema::table('services', function (Blueprint $table): void {
            $table->dropColumn('unit_cost');
        });
        Schema::table('invoice_items', function (Blueprint $table): void {
            $table->dropColumn('unit_cost_snapshot');
        });
    }
};
