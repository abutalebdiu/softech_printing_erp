<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * M09: what a shop saves once and uses again. A voter's name, parents, address and birth date are kept
     * encrypted; the voter number stays readable because a list is searched by it and must not hold it twice.
     */
    public function up(): void
    {
        Schema::create('voter_centres', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->string('name', 150);
            $table->string('address', 200)->nullable();
            $table->string('note', 200)->nullable();
            $table->dateTime('created_at');
            $table->dateTime('updated_at');

            $table->unique(['tenant_id', 'id']);
            $table->unique(['tenant_id', 'name']);
        });

        Schema::create('voter_lists', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('voter_centre_id')->nullable();
            $table->string('title', 160);
            $table->string('note', 500)->nullable();
            $table->json('details');
            $table->unsignedInteger('voter_count')->default(0);
            $table->string('original_path', 191)->nullable();
            $table->string('original_name', 191)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->dateTime('created_at');
            $table->dateTime('updated_at');

            $table->unique(['tenant_id', 'id']);
            $table->foreign(['tenant_id', 'voter_centre_id'], 'voter_lists_centre_tenant_fk')
                ->references(['tenant_id', 'id'])->on('voter_centres')->restrictOnDelete();
        });

        Schema::create('voters', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->unsignedBigInteger('tenant_id');
            $table->unsignedBigInteger('voter_list_id');
            $table->unsignedInteger('serial')->nullable();
            $table->string('voter_no', 20);
            $table->text('name');
            $table->text('father')->nullable();
            $table->text('mother')->nullable();
            $table->text('address')->nullable();
            $table->text('birth_date')->nullable();
            $table->string('area', 200)->default('');

            $table->unique(['voter_list_id', 'voter_no']);
            $table->index(['tenant_id', 'voter_list_id', 'serial', 'id'], 'voters_list_serial_index');
            $table->foreign(['tenant_id', 'voter_list_id'], 'voters_list_tenant_fk')
                ->references(['tenant_id', 'id'])->on('voter_lists')->cascadeOnDelete();
        });

        Schema::create('voter_candidates', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->string('name', 60);
            $table->string('role', 12);
            $table->string('union_name', 60)->nullable();
            $table->string('ward', 40)->nullable();
            $table->string('symbol_name', 30)->nullable();
            $table->string('phone', 20)->nullable();
            $table->string('address', 200)->nullable();
            $table->string('heading', 80)->nullable();
            $table->string('call_line', 70)->nullable();
            $table->date('vote_date')->nullable();
            $table->string('note', 500)->nullable();
            $table->longText('photo')->nullable();
            $table->longText('symbol')->nullable();
            $table->longText('poster')->nullable();
            $table->dateTime('created_at');
            $table->dateTime('updated_at');

            $table->unique(['tenant_id', 'id']);
            $table->index(['tenant_id', 'role', 'name']);
        });

        // What was made: the choices and the count, never a voter's name or details.
        Schema::create('voter_slip_runs', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('voter_candidate_id')->nullable();
            $table->string('candidate_name', 60)->nullable();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->json('options');
            $table->unsignedInteger('slip_count');
            $table->unsignedSmallInteger('part_count');
            $table->dateTime('created_at');

            $table->index(['tenant_id', 'id']);
            $table->foreign(['tenant_id', 'voter_candidate_id'], 'voter_runs_candidate_tenant_fk')
                ->references(['tenant_id', 'id'])->on('voter_candidates')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('voter_slip_runs');
        Schema::dropIfExists('voter_candidates');
        Schema::dropIfExists('voters');
        Schema::dropIfExists('voter_lists');
        Schema::dropIfExists('voter_centres');
    }
};
