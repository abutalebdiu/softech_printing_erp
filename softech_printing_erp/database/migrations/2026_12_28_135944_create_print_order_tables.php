<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Print orders from the counter QR (FR-28-01, FR-28-04, FR-14-06 to FR-14-09). A counter is told whether it only
     * takes files, as before, or takes print orders. An order gets a token, numbered from 1 each Dhaka day for the
     * whole branch, and one print job for each file.
     *
     * The token keeps the customer's name and number for billing. A file is still removed after its day: the job
     * stays and its `file_id` is emptied first.
     */
    public function up(): void
    {
        Schema::table('upload_counters', function (Blueprint $table): void {
            $table->string('mode', 24)->default('file');
        });

        Schema::create('queue_tokens', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('branch_id');
            $table->foreignId('upload_counter_id');
            $table->date('service_date');
            $table->unsignedInteger('token_no');
            $table->string('customer_name', 40);
            $table->string('customer_mobile', 20)->nullable();
            $table->string('state', 24);
            $table->dateTime('completed_at')->nullable();
            $table->dateTime('created_at');
            $table->dateTime('updated_at');

            $table->unique(['tenant_id', 'id']);
            $table->unique(['tenant_id', 'branch_id', 'service_date', 'token_no'], 'queue_tokens_day_number');
            $table->foreign(['tenant_id', 'branch_id'])->references(['tenant_id', 'id'])->on('branches')->restrictOnDelete();
            $table->foreign(['tenant_id', 'upload_counter_id'], 'queue_tokens_counter_tenant_fk')
                ->references(['tenant_id', 'id'])->on('upload_counters')->restrictOnDelete();
        });

        Schema::create('print_jobs', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('branch_id');
            $table->foreignId('queue_token_id');
            $table->foreignId('file_id')->nullable();
            $table->unsignedSmallInteger('copies');
            $table->json('settings');
            $table->string('state', 24);
            $table->dateTime('requested_at');
            $table->dateTime('completed_at')->nullable();

            $table->unique(['tenant_id', 'id']);
            $table->index(['tenant_id', 'queue_token_id', 'id'], 'print_jobs_token_listing');
            $table->index(['tenant_id', 'file_id'], 'print_jobs_file');
            $table->foreign(['tenant_id', 'branch_id'])->references(['tenant_id', 'id'])->on('branches')->restrictOnDelete();
            $table->foreign(['tenant_id', 'queue_token_id'], 'print_jobs_token_tenant_fk')
                ->references(['tenant_id', 'id'])->on('queue_tokens')->restrictOnDelete();
            $table->foreign(['tenant_id', 'file_id'], 'print_jobs_file_tenant_fk')
                ->references(['tenant_id', 'id'])->on('files')->restrictOnDelete();
        });
    }

    /**
     * Orders are the record of who was given what, so they are not thrown away by a rollback.
     */
    public function down(): void
    {
        if (DB::table('queue_tokens')->exists()) {
            throw new RuntimeException('There are print orders. Rolling back this migration would delete them.');
        }

        Schema::dropIfExists('print_jobs');
        Schema::dropIfExists('queue_tokens');
        Schema::table('upload_counters', function (Blueprint $table): void {
            $table->dropColumn('mode');
        });
    }
};
