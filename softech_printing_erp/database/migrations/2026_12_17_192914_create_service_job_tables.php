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
        Schema::create('service_jobs', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('branch_id');
            $table->foreignId('customer_id')->nullable();
            $table->string('job_no', 32);
            $table->char('public_ref', 64)->unique();
            $table->string('source', 24);
            $table->string('status', 24);
            $table->string('priority', 16);
            $table->dateTime('due_at')->nullable();
            $table->dateTime('completed_at')->nullable();
            $table->text('notes')->nullable();
            $table->unsignedInteger('version')->default(1);
            $table->timestamps();

            $table->unique(['tenant_id', 'id']);
            $table->unique(['tenant_id', 'job_no']);
            $table->index(['tenant_id', 'branch_id', 'status', 'id'], 'service_jobs_branch_status_index');
            $table->index(['tenant_id', 'branch_id', 'id'], 'service_jobs_branch_listing_index');
            $table->index(['tenant_id', 'customer_id', 'id'], 'service_jobs_customer_index');
            $table->foreign(['tenant_id', 'customer_id'])->references(['tenant_id', 'id'])->on('customers')->restrictOnDelete();
            $table->foreign(['tenant_id', 'branch_id'])->references(['tenant_id', 'id'])->on('branches')->restrictOnDelete();
        });

        $sqlite = DB::connection()->getDriverName() === 'sqlite';
        Schema::create('job_items', function (Blueprint $table) use ($sqlite): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('service_job_id');
            $table->foreignId('service_id');
            $table->string('description_snapshot', 200);
            if ($sqlite) {
                $table->string('quantity', 13);
                $table->string('unit_price', 19);
                $table->string('tax_rate', 7);
                $table->string('discount', 19);
            } else {
                $table->decimal('quantity', 12, 3);
                $table->decimal('unit_price', 18, 2);
                $table->decimal('tax_rate', 6, 3);
                $table->decimal('discount', 18, 2);
            }
            $table->json('options')->nullable();
            $table->timestamps();

            $table->unique(['tenant_id', 'id']);
            $table->unique(['tenant_id', 'service_job_id', 'service_id'], 'job_items_service_unique');
            $table->foreign(['tenant_id', 'service_job_id'])->references(['tenant_id', 'id'])->on('service_jobs')->restrictOnDelete();
            $table->foreign(['tenant_id', 'service_id'])->references(['tenant_id', 'id'])->on('services')->restrictOnDelete();
        });

        Schema::create('job_status_logs', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('service_job_id');
            $table->string('from_status', 24)->nullable();
            $table->string('to_status', 24);
            $table->foreignId('actor_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('note', 255)->nullable();
            $table->dateTime('created_at');

            $table->index(['tenant_id', 'service_job_id', 'id'], 'job_status_logs_history_index');
            $table->foreign(['tenant_id', 'service_job_id'])->references(['tenant_id', 'id'])->on('service_jobs')->restrictOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('job_status_logs');
        Schema::dropIfExists('job_items');
        Schema::dropIfExists('service_jobs');
    }
};
