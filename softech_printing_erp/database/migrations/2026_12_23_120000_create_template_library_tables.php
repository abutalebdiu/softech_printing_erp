<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A shop's own template library (M08). Starter presets live in code and are copied in, so no shop
     * ever reads another shop's rows. A published version is never edited: changes make a new version.
     */
    public function up(): void
    {
        Schema::create('template_categories', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->string('code', 32);
            $table->string('name_bn', 100);
            $table->string('name_en', 100)->nullable();
            $table->boolean('active')->default(true);
            $table->timestamps();
            $table->unique(['tenant_id', 'id']);
            $table->unique(['tenant_id', 'code']);
        });

        Schema::create('templates', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('category_id');
            $table->string('code', 40);
            $table->string('type', 24);
            $table->string('title_bn', 150);
            $table->string('title_en', 150)->nullable();
            $table->string('status', 24);
            $table->unsignedInteger('revision')->default(1);
            $table->dateTime('archived_at')->nullable();
            $table->timestamps();
            $table->unique(['tenant_id', 'id']);
            $table->unique(['tenant_id', 'code']);
            $table->index(['tenant_id', 'category_id', 'status']);
            $table->foreign(['tenant_id', 'category_id'])->references(['tenant_id', 'id'])->on('template_categories')->restrictOnDelete();
        });

        Schema::create('template_versions', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('template_id');
            $table->unsignedInteger('version');
            $table->string('locale', 5);
            $table->json('field_schema');
            $table->json('layout_payload');
            $table->dateTime('published_at')->nullable();
            $table->timestamps();
            $table->unique(['tenant_id', 'id']);
            $table->unique(['tenant_id', 'template_id', 'version']);
            $table->foreign(['tenant_id', 'template_id'])->references(['tenant_id', 'id'])->on('templates')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        if (DB::table('templates')->exists() || DB::table('template_categories')->exists()) {
            throw new RuntimeException('Template library records exist. Rolling back this migration would delete the shop\'s saved templates.');
        }

        Schema::dropIfExists('template_versions');
        Schema::dropIfExists('templates');
        Schema::dropIfExists('template_categories');
    }
};
