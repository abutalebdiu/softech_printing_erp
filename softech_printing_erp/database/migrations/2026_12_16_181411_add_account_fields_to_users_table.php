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
        Schema::table('users', function (Blueprint $table) {
            $table->string('locale', 5)->default('bn');
            $table->string('status', 24)->default('pending');
            $table->string('phone', 20)->nullable()->unique();
            $table->dateTime('phone_verified_at')->nullable();
        });

        DB::table('users')->whereNotNull('email_verified_at')->update(['status' => 'active']);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropUnique(['phone']);
            $table->dropColumn(['locale', 'status', 'phone', 'phone_verified_at']);
        });
    }
};
