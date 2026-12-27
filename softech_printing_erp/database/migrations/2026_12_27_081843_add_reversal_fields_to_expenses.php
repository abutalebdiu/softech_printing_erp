<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A wrong expense is never edited or deleted. It is marked reversed, and a new journal entry that points back to
     * the first one puts the money back on the day of the correction.
     */
    public function up(): void
    {
        Schema::table('expenses', function (Blueprint $table): void {
            $table->dateTime('reversed_at')->nullable();
            $table->unsignedBigInteger('reversed_by')->nullable();
            $table->string('reversal_reason', 255)->nullable();
        });
    }

    public function down(): void
    {
        if (DB::table('expenses')->whereNotNull('reversed_at')->exists()) {
            throw new RuntimeException('Reversed expenses exist. Rolling back would show them as spent although their journal entries were reversed.');
        }

        Schema::table('expenses', function (Blueprint $table): void {
            $table->dropColumn(['reversed_at', 'reversed_by', 'reversal_reason']);
        });
    }
};
