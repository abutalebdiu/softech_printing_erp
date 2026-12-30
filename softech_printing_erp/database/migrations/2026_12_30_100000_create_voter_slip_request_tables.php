<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A shop says it paid for the voter slip work; the platform owner calls, then answers. The permission itself stays
     * where it was (an append-only audit event, see App\VoterSlips): this table only holds what was asked and paid.
     * `platform_settings` holds the few things the platform owner sets on screen, such as the voter slip fee.
     */
    public function up(): void
    {
        $sqlite = DB::connection()->getDriverName() === 'sqlite';

        Schema::create('voter_slip_requests', function (Blueprint $table) use ($sqlite): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('submitted_by')->constrained('users')->restrictOnDelete();
            $sqlite ? $table->string('amount', 19) : $table->decimal('amount', 18, 2);
            $table->string('wallet', 16);
            $table->string('sender_number', 16);
            $table->string('state', 24);
            $table->string('decision_note', 500)->nullable();
            $table->foreignId('decided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->dateTime('decided_at')->nullable();
            $table->timestamps();

            $table->index(['tenant_id', 'state', 'id'], 'voter_slip_requests_tenant_index');
            $table->index(['state', 'id']);
        });

        Schema::create('platform_settings', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->string('name', 64)->primary();
            $table->string('value', 191);
            $table->dateTime('updated_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('platform_settings');
        Schema::dropIfExists('voter_slip_requests');
    }
};
