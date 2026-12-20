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
        $sqlite = DB::connection()->getDriverName() === 'sqlite';

        Schema::create('plans', function (Blueprint $table) use ($sqlite) {
            $table->engine('InnoDB');
            $table->id();
            $table->string('code', 32)->unique();
            $table->string('name_bn', 100);
            $table->string('name_en', 100);
            if ($sqlite) {
                $table->string('price', 19);
            } else {
                $table->decimal('price', 18, 2);
            }
            $table->unsignedInteger('term_days');
            $table->unsignedInteger('trial_days')->default(0);
            $table->unsignedInteger('branch_limit');
            $table->unsignedInteger('staff_limit');
            $table->unsignedBigInteger('storage_bytes');
            $table->string('status', 24)->default('active')->index();
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('plans');
    }
};
