<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A branch may have a counter QR for each of its counters, told apart by name. Each counter has its own inbox a
     * day, so the upload session now says which counter it belongs to. The QR a branch already had keeps its address,
     * so that the printed poster goes on working, and is named after the first counter.
     */
    public function up(): void
    {
        Schema::table('upload_counters', function (Blueprint $table): void {
            $table->string('name', 40)->default('কাউন্টার ১');
        });

        // The new index is added before the old one goes: MySQL keeps one on these columns for the foreign key.
        Schema::table('upload_counters', function (Blueprint $table): void {
            $table->unique(['tenant_id', 'branch_id', 'name']);
        });
        Schema::table('upload_counters', function (Blueprint $table): void {
            $table->dropUnique(['tenant_id', 'branch_id']);
        });

        Schema::table('upload_sessions', function (Blueprint $table): void {
            $table->foreignId('upload_counter_id')->nullable();
            $table->unique(['tenant_id', 'upload_counter_id', 'counter_date'], 'upload_sessions_counter_inbox');
            $table->foreign(['tenant_id', 'upload_counter_id'])->references(['tenant_id', 'id'])->on('upload_counters')->restrictOnDelete();
        });

        foreach (DB::table('upload_counters')->get(['id', 'tenant_id', 'branch_id']) as $counter) {
            DB::table('upload_sessions')->where('tenant_id', $counter->tenant_id)->where('branch_id', $counter->branch_id)
                ->whereNotNull('counter_date')->update(['upload_counter_id' => $counter->id]);
        }

        Schema::table('upload_sessions', function (Blueprint $table): void {
            $table->dropUnique('upload_sessions_counter_day');
        });
    }

    /**
     * Only possible while no branch has a second counter: the old tables could not hold it, and its printed QR
     * would stop working.
     */
    public function down(): void
    {
        if (DB::table('upload_counters')->select('tenant_id', 'branch_id')->groupBy('tenant_id', 'branch_id')->havingRaw('count(*) > 1')->get()->isNotEmpty()) {
            throw new RuntimeException('A branch has more than one counter QR. Rolling back this migration would lose all but one.');
        }

        Schema::table('upload_sessions', function (Blueprint $table): void {
            $table->unique(['tenant_id', 'branch_id', 'counter_date'], 'upload_sessions_counter_day');
        });
        Schema::table('upload_sessions', function (Blueprint $table): void {
            $table->dropForeign(['tenant_id', 'upload_counter_id']);
        });
        Schema::table('upload_sessions', function (Blueprint $table): void {
            $table->dropUnique('upload_sessions_counter_inbox');
        });
        Schema::table('upload_sessions', function (Blueprint $table): void {
            $table->dropColumn('upload_counter_id');
        });

        Schema::table('upload_counters', function (Blueprint $table): void {
            $table->unique(['tenant_id', 'branch_id']);
        });
        Schema::table('upload_counters', function (Blueprint $table): void {
            $table->dropUnique(['tenant_id', 'branch_id', 'name']);
        });
        Schema::table('upload_counters', function (Blueprint $table): void {
            $table->dropColumn('name');
        });
    }
};
