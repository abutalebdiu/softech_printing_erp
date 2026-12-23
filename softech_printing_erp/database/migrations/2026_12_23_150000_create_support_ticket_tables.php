<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * FR-01-13. A shop owner writes to the platform team and the team answers. Both tables are in the
     * approved table catalogue (support_tickets, ticket_messages). Messages are only ever added, never
     * edited, and the tenant id is repeated on each message so a message can never point at another
     * shop's ticket.
     */
    public function up(): void
    {
        Schema::create('support_tickets', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('opened_by')->constrained('users')->restrictOnDelete();
            $table->string('subject', 180);
            $table->string('state', 24)->default('open');
            $table->string('priority', 16)->default('normal');
            $table->foreignId('assigned_user_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->dateTime('last_message_at');
            $table->dateTime('closed_at')->nullable();
            $table->timestamps();

            $table->unique(['tenant_id', 'id']);
            $table->index(['tenant_id', 'state', 'last_message_at'], 'support_tickets_shop_listing');
            $table->index(['state', 'last_message_at', 'id'], 'support_tickets_queue');
        });

        Schema::create('ticket_messages', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('ticket_id');
            $table->foreignId('author_user_id')->constrained('users')->restrictOnDelete();
            $table->boolean('from_platform')->default(false);
            $table->text('body');
            $table->dateTime('created_at');

            $table->index(['tenant_id', 'ticket_id', 'id'], 'ticket_messages_thread');
            $table->foreign(['tenant_id', 'ticket_id'])->references(['tenant_id', 'id'])->on('support_tickets')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        if (DB::table('support_tickets')->exists()) {
            throw new RuntimeException('Support tickets exist. Rolling back this migration would delete the conversations between shops and the platform team.');
        }

        Schema::dropIfExists('ticket_messages');
        Schema::dropIfExists('support_tickets');
    }
};
