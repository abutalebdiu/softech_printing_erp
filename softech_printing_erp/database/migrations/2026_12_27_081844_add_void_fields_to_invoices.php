<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A wrong invoice is never edited or deleted. It is voided, and the job can then be billed again. `job_slot` is 1 for
     * the live invoice of a job and empty for a voided one: empty values do not collide in a unique index, so a job has
     * at most one live invoice and keeps every voided one.
     */
    public function up(): void
    {
        Schema::table('invoices', function (Blueprint $table): void {
            $table->dateTime('voided_at')->nullable();
            $table->unsignedBigInteger('voided_by')->nullable();
            $table->string('void_reason', 255)->nullable();
            $table->unsignedTinyInteger('job_slot')->nullable();
        });
        DB::table('invoices')->whereNotNull('service_job_id')->update(['job_slot' => 1]);
        Schema::table('invoices', function (Blueprint $table): void {
            $table->unique(['tenant_id', 'service_job_id', 'job_slot'], 'invoices_one_live_per_job');
        });
        Schema::table('invoices', function (Blueprint $table): void {
            $table->dropUnique(['tenant_id', 'service_job_id']);
        });
    }

    public function down(): void
    {
        if (DB::table('invoices')->where('state', 'void')->exists()) {
            throw new RuntimeException('Voided invoices exist. Rolling back would count them as sales again although their journal entries were reversed.');
        }

        Schema::table('invoices', function (Blueprint $table): void {
            $table->unique(['tenant_id', 'service_job_id']);
        });
        Schema::table('invoices', function (Blueprint $table): void {
            $table->dropUnique('invoices_one_live_per_job');
        });
        Schema::table('invoices', function (Blueprint $table): void {
            $table->dropColumn(['voided_at', 'voided_by', 'void_reason', 'job_slot']);
        });
    }
};
