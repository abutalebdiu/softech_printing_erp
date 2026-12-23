<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('service_jobs', function (Blueprint $table): void {
            $table->unique(['tenant_id', 'branch_id', 'id'], 'service_jobs_branch_identity_unique');
        });

        Schema::create('invoices', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('branch_id');
            $table->foreignId('customer_id')->nullable();
            $table->foreignId('service_job_id')->nullable();
            $table->string('invoice_no', 32);
            $table->dateTime('issued_at');
            $table->string('state', 24);
            $this->money($table, 'subtotal', 'discount', 'tax', 'total');
            $table->char('currency', 3);
            $table->unsignedInteger('version')->default(1);

            $table->unique(['tenant_id', 'id']);
            $table->unique(['tenant_id', 'invoice_no']);
            $table->unique(['tenant_id', 'service_job_id']);
            $table->index(['tenant_id', 'branch_id', 'issued_at', 'id'], 'invoices_branch_issued_index');
            $table->index(['tenant_id', 'customer_id', 'state']);
            $table->foreign(['tenant_id', 'branch_id'])->references(['tenant_id', 'id'])->on('branches')->restrictOnDelete();
            $table->foreign(['tenant_id', 'customer_id'])->references(['tenant_id', 'id'])->on('customers')->restrictOnDelete();
            $table->foreign(['tenant_id', 'branch_id', 'service_job_id'], 'invoices_branch_job_foreign')
                ->references(['tenant_id', 'branch_id', 'id'])->on('service_jobs')->restrictOnDelete();
        });

        Schema::create('invoice_items', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('invoice_id');
            $table->foreignId('job_item_id')->nullable();
            $table->foreignId('service_id')->nullable();
            $table->string('label_snapshot', 200);
            $table->string('label_en_snapshot', 200)->nullable();
            if (DB::connection()->getDriverName() === 'sqlite') {
                $table->string('quantity', 13);
            } else {
                $table->decimal('quantity', 12, 3);
            }
            $this->money($table, 'unit_price', 'discount', 'tax', 'line_total');

            $table->unique(['tenant_id', 'invoice_id', 'job_item_id'], 'invoice_items_job_line_unique');
            $table->foreign(['tenant_id', 'invoice_id'])->references(['tenant_id', 'id'])->on('invoices')->restrictOnDelete();
            $table->foreign(['tenant_id', 'job_item_id'])->references(['tenant_id', 'id'])->on('job_items')->restrictOnDelete();
            $table->foreign(['tenant_id', 'service_id'])->references(['tenant_id', 'id'])->on('services')->restrictOnDelete();
        });

        Schema::create('accounts', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->string('code', 32);
            $table->string('name_bn', 100);
            $table->string('name_en', 100)->nullable();
            $table->string('account_type', 24);
            $table->foreignId('parent_id')->nullable();
            $table->boolean('active')->default(true);

            $table->unique(['tenant_id', 'id']);
            $table->unique(['tenant_id', 'code']);
            $table->foreign(['tenant_id', 'parent_id'])->references(['tenant_id', 'id'])->on('accounts')->restrictOnDelete();
        });

        Schema::create('journal_entries', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('branch_id');
            $table->string('entry_no', 32);
            $table->string('source_type', 24);
            $table->string('source_ref', 80);
            $table->dateTime('posted_at');
            $table->string('memo', 255)->nullable();
            $table->foreignId('reversal_of_id')->nullable();
            $table->string('idempotency_key', 80);

            $table->unique(['tenant_id', 'id']);
            $table->unique(['tenant_id', 'entry_no']);
            $table->unique(['tenant_id', 'idempotency_key']);
            $table->index(['tenant_id', 'branch_id', 'posted_at']);
            $table->foreign(['tenant_id', 'branch_id'])->references(['tenant_id', 'id'])->on('branches')->restrictOnDelete();
            $table->foreign(['tenant_id', 'reversal_of_id'])->references(['tenant_id', 'id'])->on('journal_entries')->restrictOnDelete();
        });

        Schema::create('journal_lines', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('journal_entry_id');
            $table->foreignId('account_id');
            $table->foreignId('customer_id')->nullable();
            $this->money($table, 'debit', 'credit');

            $table->index(['tenant_id', 'journal_entry_id']);
            $table->index(['tenant_id', 'account_id', 'journal_entry_id']);
            $table->foreign(['tenant_id', 'journal_entry_id'])->references(['tenant_id', 'id'])->on('journal_entries')->restrictOnDelete();
            $table->foreign(['tenant_id', 'account_id'])->references(['tenant_id', 'id'])->on('accounts')->restrictOnDelete();
            $table->foreign(['tenant_id', 'customer_id'])->references(['tenant_id', 'id'])->on('customers')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        if (DB::table('invoices')->exists() || DB::table('journal_entries')->exists()) {
            throw new RuntimeException('Invoices or journal entries exist. Rolling back this migration would delete the shop\'s sales records and ledger.');
        }

        Schema::dropIfExists('journal_lines');
        Schema::dropIfExists('journal_entries');
        Schema::dropIfExists('accounts');
        Schema::dropIfExists('invoice_items');
        Schema::dropIfExists('invoices');
        Schema::table('service_jobs', function (Blueprint $table): void {
            $table->dropUnique('service_jobs_branch_identity_unique');
        });
    }

    private function money(Blueprint $table, string ...$columns): void
    {
        $sqlite = DB::connection()->getDriverName() === 'sqlite';
        foreach ($columns as $column) {
            if ($sqlite) {
                $table->string($column, 19);
            } else {
                $table->decimal($column, 18, 2);
            }
        }
    }
};
