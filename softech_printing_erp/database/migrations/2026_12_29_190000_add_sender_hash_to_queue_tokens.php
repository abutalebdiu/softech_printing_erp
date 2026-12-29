<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Who sent a print order, as a keyed hash of the address, so that one sender's printing by itself has a limit. */
    public function up(): void
    {
        Schema::table('queue_tokens', function (Blueprint $table): void {
            $table->string('sender_hash', 64)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('queue_tokens', function (Blueprint $table): void {
            $table->dropColumn('sender_hash');
        });
    }
};
