<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** A shop's saved cash memo and bill book designs (FR-08-03), one per customer's book. */
    public function up(): void
    {
        Schema::create('memo_designs', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->string('name', 100);
            $table->json('design');
            $table->timestamps();
            $table->unique(['tenant_id', 'name']);
        });
    }

    public function down(): void
    {
        if (DB::table('memo_designs')->exists()) {
            throw new RuntimeException('Saved memo designs exist. Rolling back this migration would delete them.');
        }

        Schema::dropIfExists('memo_designs');
    }
};
