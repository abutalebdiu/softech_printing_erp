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
        Schema::create('tenants', function (Blueprint $table) {
            $table->engine('InnoDB');
            $table->id();
            $table->string('slug', 100)->unique();
            $table->string('name_bn', 160);
            $table->string('name_en', 160)->nullable();
            $table->string('status', 24)->default('pending')->index();
            $table->string('business_type', 32);
            $table->dateTime('verified_at')->nullable();
            $table->json('settings')->nullable();
            $table->dateTime('created_at');
            $table->dateTime('updated_at');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('tenants');
    }
};
