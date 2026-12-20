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
        $sqlite = DB::connection()->getDriverName() === 'sqlite';
        Schema::create('subscription_payments', function (Blueprint $table) use ($sqlite) {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('subscription_id');
            $table->foreign(['tenant_id', 'subscription_id'], 'subscription_payments_term_foreign')
                ->references(['tenant_id', 'id'])->on('subscriptions')->restrictOnDelete();
            $table->foreignId('submitted_by')->constrained('users')->restrictOnDelete();
            $table->string('provider', 32);
            $table->string('submitted_ref', 120);
            $table->string('external_ref', 120)->nullable();
            if ($sqlite) {
                $table->string('amount', 19);
            } else {
                $table->decimal('amount', 18, 2);
            }
            $table->char('currency', 3)->default('BDT');
            $table->string('state', 24);
            $table->dateTime('paid_at')->nullable();
            $table->string('idempotency_key', 80);
            $table->timestamps();
            $table->unique(['provider', 'external_ref']);
            $table->unique(['tenant_id', 'idempotency_key']);
            $table->unique(['tenant_id', 'subscription_id']);
            $table->index(['tenant_id', 'state', 'id'], 'subscription_payments_tenant_state_index');
            $table->index(['state', 'id']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('subscription_payments');
    }
};
