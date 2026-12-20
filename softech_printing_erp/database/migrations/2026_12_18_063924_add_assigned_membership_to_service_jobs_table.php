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
        Schema::table('service_jobs', function (Blueprint $table): void {
            $table->foreignId('assigned_membership_id')->nullable();
            $table->index(['tenant_id', 'assigned_membership_id'], 'service_jobs_assignee_index');
            $table->foreign(['tenant_id', 'assigned_membership_id'])
                ->references(['tenant_id', 'id'])->on('memberships')->restrictOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('service_jobs', function (Blueprint $table): void {
            $table->dropForeign(['tenant_id', 'assigned_membership_id']);
            $table->dropIndex('service_jobs_assignee_index');
            $table->dropColumn('assigned_membership_id');
        });
    }
};
