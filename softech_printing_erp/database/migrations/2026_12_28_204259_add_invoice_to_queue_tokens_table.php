<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * The bill of a print order (M13 with M14). One invoice belongs to at most one order; an order whose invoice was
     * voided is billed again by pointing it at the new one.
     */
    public function up(): void
    {
        Schema::table('queue_tokens', function (Blueprint $table): void {
            $table->foreignId('invoice_id')->nullable();

            $table->unique(['tenant_id', 'invoice_id']);
            $table->foreign(['tenant_id', 'invoice_id'])->references(['tenant_id', 'id'])->on('invoices')->restrictOnDelete();
        });
    }

    /**
     * Which order a bill was for is part of the record, so it is not thrown away by a rollback.
     */
    public function down(): void
    {
        if (DB::table('queue_tokens')->whereNotNull('invoice_id')->exists()) {
            throw new RuntimeException('Print orders have bills. Rolling back this migration would lose which order each bill was for.');
        }

        Schema::table('queue_tokens', function (Blueprint $table): void {
            $table->dropForeign(['tenant_id', 'invoice_id']);
            $table->dropUnique(['tenant_id', 'invoice_id']);
            $table->dropColumn('invoice_id');
        });
    }
};
