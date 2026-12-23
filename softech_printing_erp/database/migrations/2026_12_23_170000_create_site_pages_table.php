<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * FR-01-14. Pages of the public site that the platform team writes and publishes, for example the
     * terms or an "about" page. The table is in the approved catalogue (site_pages). `tenant_id` stays
     * empty for these platform pages and is kept for shop websites later (M36), where `scope_key`
     * will hold the shop. Nothing writes a shop page yet.
     */
    public function up(): void
    {
        Schema::create('site_pages', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->nullable()->constrained()->restrictOnDelete();
            $table->string('scope_key', 64);
            $table->string('slug', 120);
            $table->string('title_bn', 180);
            $table->string('title_en', 180)->nullable();
            $table->text('body_bn');
            $table->text('body_en')->nullable();
            $table->json('seo')->nullable();
            $table->string('state', 24)->default('draft');
            $table->dateTime('published_at')->nullable();
            $table->timestamps();

            $table->unique(['scope_key', 'slug']);
            $table->index(['scope_key', 'state', 'published_at', 'id'], 'site_pages_public_listing');
        });
    }

    public function down(): void
    {
        if (DB::table('site_pages')->exists()) {
            throw new RuntimeException('Site pages exist. Rolling back this migration would delete the pages the platform team has written.');
        }

        Schema::dropIfExists('site_pages');
    }
};
