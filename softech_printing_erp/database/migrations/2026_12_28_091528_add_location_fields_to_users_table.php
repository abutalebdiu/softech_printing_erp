<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Nullable, because accounts opened before registration asked for these have none.
     */
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->string('district', 60)->nullable();
            $table->string('upazila', 60)->nullable();
            $table->string('address', 500)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn(['district', 'upazila', 'address']);
        });
    }
};
