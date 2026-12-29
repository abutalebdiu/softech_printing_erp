<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * The app a shop paid with and the number it sent the money from, so the reviewer can find the transaction.
     * Payments made before this have neither.
     */
    public function up(): void
    {
        Schema::table('subscription_payments', function (Blueprint $table): void {
            $table->string('wallet', 16)->nullable();
            $table->string('sender_number', 16)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('subscription_payments', function (Blueprint $table): void {
            $table->dropColumn(['wallet', 'sender_number']);
        });
    }
};
