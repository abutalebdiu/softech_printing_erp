<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * FR-23-01 to 23-12.
     *
     * print_rate_cards is new. A shop's prices for sizes, paper weights, finishing, discounts and charges
     * are one document that a quote has to cite by version, so it is stored as bounded versioned rules,
     * which the schema rules allow for JSON. services.pricing_rules was not used because it belongs to a
     * single service and these tables are shared by every print job. A rate card is only ever added to.
     *
     * quotes is the catalogued table. It differs from the catalogue in four ways: the calculator quotes
     * before a job exists, so there is no service_job_id yet (M27 adds the link); the branch, total, rate
     * card, creator and idempotency reference are columns because they are filtered on; the lines of a
     * calculator quote are a frozen breakdown rather than catalogue services, so they stay in
     * totals_snapshot and quote_items is not created until M27 makes quote rows editable.
     */
    public function up(): void
    {
        $sqlite = DB::connection()->getDriverName() === 'sqlite';

        Schema::create('print_rate_cards', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->unsignedInteger('version');
            $table->json('rules');
            $table->foreignId('created_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->dateTime('created_at');

            $table->unique(['tenant_id', 'version']);
            $table->unique(['tenant_id', 'id']);
        });

        Schema::create('quotes', function (Blueprint $table) use ($sqlite): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('branch_id');
            $table->unsignedBigInteger('rate_card_id');
            $table->string('quote_no', 32);
            $table->unsignedInteger('version')->default(1);
            $table->string('state', 24)->default('issued');
            $table->char('public_ref', 64)->unique();
            $table->string('note', 120)->nullable();
            $sqlite ? $table->string('total', 19) : $table->decimal('total', 18, 2);
            $table->json('totals_snapshot');
            $table->foreignId('created_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['tenant_id', 'quote_no', 'version']);
            $table->unique(['tenant_id', 'id']);
            $table->index(['tenant_id', 'branch_id', 'id'], 'quotes_listing_index');
            $table->foreign(['tenant_id', 'branch_id'])->references(['tenant_id', 'id'])->on('branches')->restrictOnDelete();
            $table->foreign(['tenant_id', 'rate_card_id'])->references(['tenant_id', 'id'])->on('print_rate_cards')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        if (DB::table('quotes')->exists() || DB::table('print_rate_cards')->exists()) {
            throw new RuntimeException('Quotes or rate cards exist. Rolling back would delete the prices shops quoted to customers.');
        }

        Schema::dropIfExists('quotes');
        Schema::dropIfExists('print_rate_cards');
    }
};
