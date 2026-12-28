<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A shop can give a customer a private link to see one job. Only a hash of the link's secret is kept.
     */
    public function up(): void
    {
        Schema::table('service_jobs', function (Blueprint $table): void {
            $table->char('tracking_token_hash', 64)->nullable()->unique();
            $table->dateTime('tracking_expires_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('service_jobs', function (Blueprint $table): void {
            $table->dropUnique(['tracking_token_hash']);
            $table->dropColumn(['tracking_token_hash', 'tracking_expires_at']);
        });
    }
};
