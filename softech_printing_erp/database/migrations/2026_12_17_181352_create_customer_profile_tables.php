<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('customers', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('name', 160);
            $table->string('phone', 20)->nullable();
            $table->string('email', 191)->nullable();
            $table->text('address')->nullable();
            $table->dateTime('archived_at')->nullable();
            $table->dateTime('created_at');
            $table->dateTime('updated_at');

            $table->unique(['tenant_id', 'id']);
            $table->unique(['tenant_id', 'user_id']);
            $table->index(['tenant_id', 'phone']);
            $table->index(['tenant_id', 'archived_at', 'name', 'id'], 'customers_tenant_name_index');
        });

        Schema::create('consent_records', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('customer_id');
            $table->string('purpose', 40);
            $table->boolean('decision');
            $table->string('policy_version', 32);
            $table->dateTime('occurred_at');
            $table->foreignId('actor_user_id')->nullable()->constrained('users')->nullOnDelete();

            $table->index(['tenant_id', 'customer_id', 'purpose', 'occurred_at', 'id'], 'consent_customer_history_index');
            $table->foreign(['tenant_id', 'customer_id'], 'consent_customer_tenant_fk')
                ->references(['tenant_id', 'id'])->on('customers')->restrictOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('consent_records');
        Schema::dropIfExists('customers');
    }
};
