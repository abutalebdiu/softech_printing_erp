<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('invoices', function (Blueprint $table): void {
            $table->uuid('counter_key')->nullable();
            $table->unique(['tenant_id', 'counter_key']);
        });
        Schema::table('invoice_items', function (Blueprint $table): void {
            $table->string('unit_snapshot', 16)->nullable();
        });
    }

    public function down(): void
    {
        if (DB::table('invoices')->whereNotNull('counter_key')->exists() || DB::table('invoice_items')->whereNotNull('unit_snapshot')->exists()) {
            throw new RuntimeException('Counter sales or invoice unit snapshots exist. Rolling back would remove invoice history or replay keys.');
        }

        Schema::table('invoice_items', function (Blueprint $table): void {
            $table->dropColumn('unit_snapshot');
        });
        Schema::table('invoices', function (Blueprint $table): void {
            $table->dropUnique(['tenant_id', 'counter_key']);
            $table->dropColumn('counter_key');
        });
    }
};
