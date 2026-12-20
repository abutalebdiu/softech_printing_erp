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
        Schema::create('plan_modules', function (Blueprint $table) {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('plan_id')->constrained()->restrictOnDelete();
            $table->string('module_code', 8);
            $table->boolean('enabled')->default(true);
            $table->json('limits')->nullable();
            $table->timestamps();
            $table->unique(['plan_id', 'module_code']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('plan_modules');
    }
};
