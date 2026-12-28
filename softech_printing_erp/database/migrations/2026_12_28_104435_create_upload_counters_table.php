<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A branch's permanent counter QR (FR-11-01). It is a table of its own because an upload session is a link that
     * expires and is pruned, while this one is a lasting setting of a branch, one for each. The files sent through it
     * still go into upload sessions, one for each Dhaka day, told apart by `counter_date`. Today's code is worked out
     * when it is needed and is not stored.
     */
    public function up(): void
    {
        Schema::create('upload_counters', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('branch_id');
            $table->char('token_hash', 64)->unique();
            $table->text('token_encrypted');
            $table->unsignedInteger('code_version');
            $table->string('state', 24);
            $table->dateTime('created_at');
            $table->dateTime('updated_at');

            $table->unique(['tenant_id', 'id']);
            $table->unique(['tenant_id', 'branch_id']);
            $table->foreign(['tenant_id', 'branch_id'])->references(['tenant_id', 'id'])->on('branches')->restrictOnDelete();
        });

        Schema::table('upload_sessions', function (Blueprint $table): void {
            $table->date('counter_date')->nullable();
            $table->unique(['tenant_id', 'branch_id', 'counter_date'], 'upload_sessions_counter_day');
        });
    }

    /**
     * Printed counter QR codes stop working for good. Files already received stay until they expire.
     */
    public function down(): void
    {
        Schema::table('upload_sessions', function (Blueprint $table): void {
            $table->dropUnique('upload_sessions_counter_day');
            $table->dropColumn('counter_date');
        });
        Schema::dropIfExists('upload_counters');
    }
};
