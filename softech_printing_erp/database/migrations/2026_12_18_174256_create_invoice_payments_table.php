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
            $table->unique(['tenant_id', 'branch_id', 'id'], 'invoices_branch_identity_unique');
        });

        Schema::create('payments', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('branch_id');
            $table->foreignId('invoice_id');
            $table->string('method', 24);
            $table->string('provider', 32)->nullable();
            $table->string('external_ref', 120)->nullable();
            $table->string('idempotency_key', 80);
            if (DB::connection()->getDriverName() === 'sqlite') {
                $table->string('amount', 19);
            } else {
                $table->decimal('amount', 18, 2);
            }
            $table->string('direction', 16);
            $table->string('status', 24);
            $table->dateTime('paid_at')->nullable();
            $table->foreignId('reversal_of_id')->nullable();

            $table->unique(['tenant_id', 'id']);
            $table->unique(['tenant_id', 'idempotency_key']);
            $table->unique(['provider', 'external_ref']);
            $table->index(['tenant_id', 'branch_id', 'invoice_id', 'status', 'direction', 'paid_at', 'id'], 'payments_invoice_receipts_index');
            $table->foreign(['tenant_id', 'branch_id'])->references(['tenant_id', 'id'])->on('branches')->restrictOnDelete();
            $table->foreign(['tenant_id', 'branch_id', 'invoice_id'], 'payments_branch_invoice_foreign')
                ->references(['tenant_id', 'branch_id', 'id'])->on('invoices')->restrictOnDelete();
            $table->foreign(['tenant_id', 'reversal_of_id'])->references(['tenant_id', 'id'])->on('payments')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        if (DB::table('payments')->exists()) {
            throw new RuntimeException('Payment records exist. Rolling back this migration would leave their journal entries without a source.');
        }

        Schema::dropIfExists('payments');
        Schema::table('invoices', function (Blueprint $table): void {
            $table->dropUnique('invoices_branch_identity_unique');
        });
    }
};
