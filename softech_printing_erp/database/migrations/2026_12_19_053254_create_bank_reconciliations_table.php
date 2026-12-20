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
        Schema::create('bank_reconciliations', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->foreignId('tenant_id');
            $table->foreignId('payment_id');
            $table->date('statement_date');
            $table->foreignId('confirmed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->dateTime('confirmed_at');
            $table->primary(['tenant_id', 'payment_id']);
            $table->foreign(['tenant_id', 'payment_id'])->references(['tenant_id', 'id'])->on('payments')->restrictOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (DB::table('bank_reconciliations')->exists()) {
            throw new RuntimeException('Bank reconciliations exist. Rolling back this migration would remove recorded statement matches.');
        }

        Schema::dropIfExists('bank_reconciliations');
    }
};
