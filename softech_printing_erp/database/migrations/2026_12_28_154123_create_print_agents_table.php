<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Auto print (FR-14-10, FR-14-13): a PC in the shop with the Print Agent takes a counter's orders and prints them
     * itself. `print_agents` are the connected PCs; only the hashes of a PC's token and of its one-time connect code are
     * kept. A counter set to auto says how many pages an order may have without a person. An order remembers that it
     * was taken for auto print, and each of its jobs which PC took it and why it was not printed.
     */
    public function up(): void
    {
        Schema::create('print_agents', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('branch_id');
            $table->string('name', 60);
            $table->char('pair_code_hash', 64)->nullable()->unique();
            $table->dateTime('pair_expires_at')->nullable();
            $table->char('token_hash', 64)->nullable()->unique();
            // What the PC says it has: every printer's name, and which two the shop chose on it.
            $table->json('printers')->nullable();
            $table->boolean('paused')->default(false);
            $table->dateTime('last_seen_at')->nullable();
            $table->dateTime('revoked_at')->nullable();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->dateTime('created_at');
            $table->dateTime('updated_at');

            $table->unique(['tenant_id', 'id']);
            $table->index(['tenant_id', 'branch_id', 'id'], 'print_agents_branch');
            $table->foreign(['tenant_id', 'branch_id'])->references(['tenant_id', 'id'])->on('branches')->restrictOnDelete();
        });

        Schema::table('upload_counters', function (Blueprint $table): void {
            $table->unsignedSmallInteger('auto_max_pages')->default(20);
        });
        Schema::table('queue_tokens', function (Blueprint $table): void {
            $table->boolean('auto')->default(false);
        });
        Schema::table('print_jobs', function (Blueprint $table): void {
            $table->foreignId('print_agent_id')->nullable();
            $table->dateTime('claimed_at')->nullable();
            $table->string('problem', 40)->nullable();

            $table->index(['tenant_id', 'print_agent_id', 'state'], 'print_jobs_agent');
            $table->foreign(['tenant_id', 'print_agent_id'], 'print_jobs_agent_tenant_fk')
                ->references(['tenant_id', 'id'])->on('print_agents')->restrictOnDelete();
        });
    }

    /**
     * Which PC printed what is part of the record of an order, so it is not thrown away by a rollback.
     */
    public function down(): void
    {
        if (DB::table('print_jobs')->whereNotNull('print_agent_id')->exists()) {
            throw new RuntimeException('Connected PCs have printed orders. Rolling back this migration would lose which PC printed them.');
        }

        // A counter left on auto goes back to taking print orders.
        DB::table('upload_counters')->where('mode', 'auto')->update(['mode' => 'print']);
        Schema::table('print_jobs', function (Blueprint $table): void {
            $table->dropForeign('print_jobs_agent_tenant_fk');
            $table->dropIndex('print_jobs_agent');
            $table->dropColumn(['print_agent_id', 'claimed_at', 'problem']);
        });
        Schema::table('queue_tokens', function (Blueprint $table): void {
            $table->dropColumn('auto');
        });
        Schema::table('upload_counters', function (Blueprint $table): void {
            $table->dropColumn('auto_max_pages');
        });
        Schema::dropIfExists('print_agents');
    }
};
