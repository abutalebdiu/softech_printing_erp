<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        $usesSqlite = DB::connection()->getDriverName() === 'sqlite';

        Schema::create('services', function (Blueprint $table) use ($usesSqlite) {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('category_id');
            $table->foreign(['tenant_id', 'category_id'])->references(['tenant_id', 'id'])->on('service_categories')->restrictOnDelete();
            $table->string('code', 32);
            $table->string('name_bn', 140);
            $table->string('name_en', 140)->nullable();
            $table->string('unit', 24);
            if ($usesSqlite) {
                $table->string('base_price', 19);
            } else {
                $table->decimal('base_price', 18, 2);
            }
            $table->boolean('is_public')->default(false);
            $table->boolean('active')->default(true);
            $table->json('pricing_rules')->nullable();
            $table->dateTime('archived_at')->nullable();
            $table->timestamps();
            $table->unique(['tenant_id', 'code']);
            $table->unique(['tenant_id', 'id']);
            $table->index(['tenant_id', 'category_id', 'active']);
            $table->index(['tenant_id', 'archived_at', 'id'], 'services_listing_index');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('services');
    }
};
