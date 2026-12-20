<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('upload_sessions', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('branch_id');
            $table->char('token_hash', 64)->unique();
            $table->string('pin_hash');
            $table->dateTime('expires_at');
            $table->unsignedInteger('max_files');
            $table->string('state', 24);
            $table->dateTime('created_at');
            $table->dateTime('updated_at');

            $table->unique(['tenant_id', 'id']);
            $table->index(['tenant_id', 'branch_id', 'state', 'expires_at'], 'upload_sessions_branch_expiry');
            $table->index(['expires_at', 'id']);
            $table->foreign(['tenant_id', 'branch_id'])->references(['tenant_id', 'id'])->on('branches')->restrictOnDelete();
        });

        Schema::create('files', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('upload_session_id')->nullable();
            $table->string('storage_key')->unique();
            $table->string('original_name');
            $table->string('mime', 100);
            $table->unsignedBigInteger('size_bytes');
            $table->char('sha256', 64);
            $table->string('scan_status', 24);
            $table->string('sensitivity', 24);
            $table->dateTime('expires_at')->nullable();
            $table->dateTime('deleted_at')->nullable();
            $table->json('metadata')->nullable();
            $table->dateTime('created_at');
            $table->dateTime('updated_at');

            $table->unique(['tenant_id', 'id']);
            $table->index(['tenant_id', 'upload_session_id', 'id'], 'files_upload_session_listing');
            $table->index(['expires_at', 'id']);
            $table->foreign(['tenant_id', 'upload_session_id'], 'files_upload_session_tenant_fk')
                ->references(['tenant_id', 'id'])->on('upload_sessions')->restrictOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('files');
        Schema::dropIfExists('upload_sessions');
    }
};
