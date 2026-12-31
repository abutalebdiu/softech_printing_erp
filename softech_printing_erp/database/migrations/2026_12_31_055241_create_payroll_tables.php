<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A shop's workers and their pay. A worker is a name on the payroll, not a login: a machine operator or a helper
     * is paid without ever opening the software.
     *
     * Money paid, as an advance or as salary, is also an expense: that is what puts it in the cashbook. A salary that
     * an advance covered in full pays nothing, so it has no expense and is cancelled by `cancelled_at` alone.
     */
    public function up(): void
    {
        $sqlite = DB::connection()->getDriverName() === 'sqlite';

        Schema::create('employees', function (Blueprint $table) use ($sqlite): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('branch_id');
            $table->string('name', 120);
            $table->string('phone', 20)->nullable();
            $table->string('designation', 80)->nullable();
            $sqlite ? $table->string('monthly_salary', 19) : $table->decimal('monthly_salary', 18, 2);
            $table->date('joined_on')->nullable();
            $table->date('left_on')->nullable();
            $table->timestamps();

            $table->unique(['tenant_id', 'id']);
            $table->unique(['tenant_id', 'branch_id', 'id'], 'employees_branch_identity_unique');
            $table->index(['tenant_id', 'branch_id', 'left_on']);
            $table->foreign(['tenant_id', 'branch_id'])->references(['tenant_id', 'id'])->on('branches')->restrictOnDelete();
        });

        Schema::create('attendance', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('branch_id');
            $table->unsignedBigInteger('employee_id');
            $table->date('day');
            $table->string('state', 8);
            $table->foreignId('marked_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->dateTime('updated_at');

            $table->unique(['tenant_id', 'employee_id', 'day']);
            $table->index(['tenant_id', 'branch_id', 'day']);
            $table->foreign(['tenant_id', 'branch_id', 'employee_id'], 'attendance_employee_foreign')
                ->references(['tenant_id', 'branch_id', 'id'])->on('employees')->restrictOnDelete();
        });

        Schema::create('payroll_entries', function (Blueprint $table) use ($sqlite): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('branch_id');
            $table->unsignedBigInteger('employee_id');
            $table->string('kind', 8);
            // The month a salary is for, as its first day. An advance belongs to no month.
            $table->date('month')->nullable();
            foreach (['gross', 'bonus', 'deduction', 'advance_adjusted', 'amount'] as $column) {
                $sqlite ? $table->string($column, 19) : $table->decimal($column, 18, 2);
            }
            $table->string('method', 24);
            $table->string('note', 255)->nullable();
            $table->unsignedBigInteger('expense_id')->nullable();
            $table->dateTime('cancelled_at')->nullable();
            $table->uuid('idempotency_key');
            $table->foreignId('created_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->dateTime('created_at');

            $table->unique(['tenant_id', 'id']);
            $table->unique(['tenant_id', 'idempotency_key']);
            $table->unique(['tenant_id', 'expense_id']);
            $table->index(['tenant_id', 'employee_id', 'kind', 'month']);
            $table->foreign(['tenant_id', 'branch_id', 'employee_id'], 'payroll_entries_employee_foreign')
                ->references(['tenant_id', 'branch_id', 'id'])->on('employees')->restrictOnDelete();
            $table->foreign(['tenant_id', 'expense_id'])->references(['tenant_id', 'id'])->on('expenses')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        if (DB::table('payroll_entries')->exists() || DB::table('employees')->exists()) {
            throw new RuntimeException('Payroll records exist. Rolling back would remove what the shops paid their workers.');
        }

        Schema::dropIfExists('payroll_entries');
        Schema::dropIfExists('attendance');
        Schema::dropIfExists('employees');
    }
};
