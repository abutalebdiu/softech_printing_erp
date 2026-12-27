<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A job can now be corrected before it is billed. What changed is kept in the job's history.
     */
    public function up(): void
    {
        Schema::table('job_status_logs', function (Blueprint $table): void {
            $table->json('changes')->nullable();
        });
    }

    public function down(): void
    {
        if (DB::table('job_status_logs')->whereNotNull('changes')->exists()) {
            throw new RuntimeException('Jobs have been edited. Rolling back would delete the record of what was changed.');
        }

        Schema::table('job_status_logs', function (Blueprint $table): void {
            $table->dropColumn('changes');
        });
    }
};
