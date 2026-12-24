<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Short job numbers (JOB-1001, JOB-1002 ...) that a customer can say on the phone. This table is not in the
     * approved table catalogue and is added for one reason: a shop's next number must be handed out under a lock
     * that is held only for that, so two branches of the same shop saving a job at the same moment never get the
     * same number and never wait on each other's other work. The other ways need no table but are worse: the
     * largest number in `service_jobs` would be read from every job of the shop on each save and could not be
     * locked, and locking the shop's own row would also block invoices and payments. One row per shop; the row
     * is created by the first job the shop saves. Jobs saved before this change keep their old numbers.
     */
    public function up(): void
    {
        Schema::create('service_job_sequences', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->foreignId('tenant_id')->primary()->constrained()->restrictOnDelete();
            $table->unsignedInteger('last_serial');
        });
    }

    public function down(): void
    {
        if (DB::table('service_job_sequences')->exists()) {
            throw new RuntimeException('Shops already have job numbers. Rolling back this migration would restart them from the first number and repeat numbers that were already used.');
        }

        Schema::dropIfExists('service_job_sequences');
    }
};
