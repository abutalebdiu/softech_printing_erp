<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** A wrong purchase receipt is never edited or deleted. It is voided, and its goods are taken out of stock again. */
    public function up(): void
    {
        Schema::table('purchases', function (Blueprint $table): void {
            $table->dateTime('voided_at')->nullable();
            $table->unsignedBigInteger('voided_by')->nullable();
            $table->string('void_reason', 200)->nullable();
        });
    }

    public function down(): void
    {
        if (DB::table('purchases')->where('state', 'void')->exists()) {
            throw new RuntimeException('Voided purchases exist. Rolling back would count them as goods bought again.');
        }

        Schema::table('purchases', function (Blueprint $table): void {
            $table->dropColumn(['voided_at', 'voided_by', 'void_reason']);
        });
    }
};
