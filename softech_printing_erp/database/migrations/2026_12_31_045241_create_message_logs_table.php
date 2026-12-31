<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * The mail and SMS the platform tried to send, for its owner to look through and send again (admin/messaging/history).
     * There is deliberately no column for the text: it can carry a reset link or a code.
     */
    public function up(): void
    {
        Schema::create('message_logs', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->string('channel', 8);
            $table->string('kind', 32);
            $table->string('recipient', 191);
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('tenant_id')->nullable()->constrained()->nullOnDelete();
            $table->boolean('sent');
            $table->string('error', 500)->nullable();
            $table->dateTime('created_at');

            $table->index(['channel', 'id']);
            $table->index(['sent', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('message_logs');
    }
};
