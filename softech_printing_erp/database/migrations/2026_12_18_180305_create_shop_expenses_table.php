<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('expenses', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('branch_id');
            $table->foreignId('account_id');
            $table->string('description', 255);
            if (DB::connection()->getDriverName() === 'sqlite') {
                $table->string('amount', 19);
            } else {
                $table->decimal('amount', 18, 2);
            }
            $table->date('expense_date');
            $table->string('method', 24);
            $table->string('state', 24);
            $table->foreignId('journal_entry_id')->nullable();
            $table->uuid('idempotency_key');

            $table->unique(['tenant_id', 'id']);
            $table->unique(['tenant_id', 'idempotency_key']);
            $table->unique(['tenant_id', 'journal_entry_id']);
            $table->index(['tenant_id', 'branch_id', 'expense_date', 'id'], 'expenses_branch_date_index');
            $table->foreign(['tenant_id', 'branch_id'])->references(['tenant_id', 'id'])->on('branches')->restrictOnDelete();
            $table->foreign(['tenant_id', 'account_id'])->references(['tenant_id', 'id'])->on('accounts')->restrictOnDelete();
            $table->foreign(['tenant_id', 'journal_entry_id'])->references(['tenant_id', 'id'])->on('journal_entries')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        if (DB::table('expenses')->exists()) {
            throw new RuntimeException('Expense records exist. Rolling back this migration would leave their journal entries without a source.');
        }

        Schema::dropIfExists('expenses');
    }
};
