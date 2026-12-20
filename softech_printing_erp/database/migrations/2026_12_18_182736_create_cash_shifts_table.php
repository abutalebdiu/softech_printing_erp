<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $sqlite = DB::connection()->getDriverName() === 'sqlite';
        Schema::create('cash_shifts', function (Blueprint $table) use ($sqlite): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('branch_id');
            $table->foreignId('cashier_user_id')->constrained('users')->restrictOnDelete();
            $table->date('business_date');
            $table->dateTime('opened_at');
            $table->dateTime('closed_at')->nullable();
            $table->string('state', 24);
            $table->uuid('opening_key');
            // Only the active drawer occupies this slot.
            $table->unsignedTinyInteger('open_slot')->nullable();
            // The last shift anchors a finalized day.
            $table->date('finalized_day')->nullable();
            $table->dateTime('finalized_at')->nullable();
            foreach (['opening_amount', 'received_amount', 'spent_amount', 'expected_amount', 'counted_amount'] as $column) {
                $amount = $sqlite ? $table->string($column, 26) : $table->decimal($column, 24, 2);
                $amount->nullable($column !== 'opening_amount');
            }

            $table->unique(['tenant_id', 'branch_id', 'id'], 'cash_shifts_branch_identity_unique');
            $table->unique(['tenant_id', 'branch_id', 'open_slot']);
            $table->unique(['tenant_id', 'branch_id', 'finalized_day']);
            $table->unique(['tenant_id', 'opening_key']);
            $table->index(['tenant_id', 'branch_id', 'business_date', 'id'], 'cash_shifts_branch_day_index');
            $table->foreign(['tenant_id', 'branch_id'])->references(['tenant_id', 'id'])->on('branches')->restrictOnDelete();
        });

        Schema::table('journal_entries', function (Blueprint $table): void {
            $table->foreignId('cash_shift_id')->nullable();
            $table->index(['tenant_id', 'branch_id', 'cash_shift_id'], 'journal_entries_cash_shift_index');
            $table->foreign(['tenant_id', 'branch_id', 'cash_shift_id'])
                ->references(['tenant_id', 'branch_id', 'id'])->on('cash_shifts')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        if (DB::table('cash_shifts')->exists()) {
            throw new RuntimeException('Cash shift records exist. Rolling back this migration would remove recorded counts and day closings.');
        }

        Schema::table('journal_entries', function (Blueprint $table): void {
            $table->dropForeign(['tenant_id', 'branch_id', 'cash_shift_id']);
            $table->dropIndex('journal_entries_cash_shift_index');
            $table->dropColumn('cash_shift_id');
        });
        Schema::dropIfExists('cash_shifts');
    }
};
