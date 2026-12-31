<?php

namespace App;

use App\Models\User;
use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * A branch's workers: who came, what each is paid, and what was given ahead. Everything paid out is recorded as an
 * expense too, so the cashbook and the income and expense report count it without anyone typing it twice.
 *
 * The owner, a manager and an accountant may do this, the same people who may record an expense.
 */
final class Payroll
{
    public const ADVANCE = 'advance';

    public const SALARY = 'salary';

    /** The expense account salaries and advances are booked to. */
    public const ACCOUNT = '5600';

    public const STATES = ['present', 'absent', 'half', 'leave'];

    /** How many months back a salary can still be paid for. */
    public const MONTHS_BACK = 12;

    public static function employees(object $workspace): Builder
    {
        return DB::table('employees')->where('employees.tenant_id', $workspace->tenant_id)
            ->where('employees.branch_id', $workspace->branch_id);
    }

    public static function entries(object $workspace): Builder
    {
        return DB::table('payroll_entries')->where('payroll_entries.tenant_id', $workspace->tenant_id)
            ->where('payroll_entries.branch_id', $workspace->branch_id);
    }

    /**
     * What each worker was given ahead and has not had taken out of a salary yet. A worker with nothing is left out.
     *
     * @return array<int, string>
     */
    public static function advances(object $workspace, ?int $employee = null): array
    {
        $rows = self::entries($workspace)->whereNull('cancelled_at')
            ->when($employee !== null, fn (Builder $query) => $query->where('employee_id', $employee))
            ->get(['employee_id', 'kind', 'amount', 'advance_adjusted']);
        $balances = [];
        foreach ($rows as $row) {
            $balance = $balances[$row->employee_id] ?? BigDecimal::zero()->toScale(2);
            $balances[$row->employee_id] = $row->kind === self::ADVANCE
                ? $balance->plus((string) $row->amount)
                : $balance->minus((string) $row->advance_adjusted);
        }

        return array_map(strval(...), array_filter($balances, fn (BigDecimal $balance): bool => ! $balance->isZero()));
    }

    /** The first days of the months a salary can be paid for, this month first. @return list<string> */
    public static function months(): array
    {
        $month = CarbonImmutable::now(Cashbook::TIMEZONE)->startOfMonth();

        return array_map(fn (int $back): string => $month->subMonthsNoOverflow($back)->toDateString(), range(0, self::MONTHS_BACK - 1));
    }

    /**
     * How often each worker came in a month.
     *
     * @return array<int, array{present: int, absent: int, half: int, leave: int}>
     */
    public static function monthAttendance(object $workspace, string $month, ?int $employee = null): array
    {
        $start = CarbonImmutable::parse($month)->startOfMonth();
        $rows = DB::table('attendance')->where('tenant_id', $workspace->tenant_id)->where('branch_id', $workspace->branch_id)
            ->where('day', '>=', $start->toDateString())->where('day', '<', $start->addMonth()->toDateString())
            ->when($employee !== null, fn (Builder $query) => $query->where('employee_id', $employee))
            ->selectRaw('employee_id, state, COUNT(*) AS days')->groupBy('employee_id', 'state')->get();
        $counts = [];
        foreach ($rows as $row) {
            $counts[$row->employee_id] ??= array_fill_keys(self::STATES, 0);
            $counts[$row->employee_id][$row->state] = (int) $row->days;
        }

        return $counts;
    }

    /**
     * What the days missed would take off a month's salary, at a thirtieth of it for a day, in whole taka. Leave is
     * paid. It is only suggested: the person paying decides.
     *
     * @param  array{present: int, absent: int, half: int, leave: int}|null  $days
     */
    public static function suggestedDeduction(string $salary, ?array $days): string
    {
        $halves = ($days['absent'] ?? 0) * 2 + ($days['half'] ?? 0);
        $amount = BigDecimal::of($salary)->multipliedBy($halves)->dividedBy(60, 0, RoundingMode::HalfUp);

        return (string) ($amount->isGreaterThan($salary) ? BigDecimal::of($salary) : $amount)->toScale(2);
    }

    /**
     * The workers who were on the books on a day, each with how they were marked.
     *
     * @return Collection<int, object>
     */
    public static function dayMarks(object $workspace, string $day): Collection
    {
        return self::employees($workspace)
            ->where(fn (Builder $query) => $query->whereNull('employees.joined_on')->orWhere('employees.joined_on', '<=', $day))
            ->where(fn (Builder $query) => $query->whereNull('employees.left_on')->orWhere('employees.left_on', '>=', $day))
            ->leftJoin('attendance', function (JoinClause $join) use ($day): void {
                $join->on('attendance.tenant_id', '=', 'employees.tenant_id')->on('attendance.employee_id', '=', 'employees.id')
                    ->where('attendance.day', $day);
            })->orderBy('employees.name')->orderBy('employees.id')
            ->get(['employees.id', 'employees.name', 'employees.designation', 'attendance.state']);
    }

    /** @param array{name: string, phone?: ?string, designation?: ?string, monthly_salary: string, joined_on?: ?string} $input */
    public static function saveEmployee(object $workspace, User $actor, array $input, ?int $id): int
    {
        return DB::transaction(function () use ($workspace, $actor, $input, $id): int {
            self::lock($workspace, $actor);
            $fields = [
                'name' => $input['name'], 'phone' => $input['phone'] ?? null, 'designation' => $input['designation'] ?? null,
                'monthly_salary' => Money::decimal($input['monthly_salary']), 'joined_on' => $input['joined_on'] ?? null,
                'updated_at' => now(),
            ];
            if ($id === null) {
                $id = DB::table('employees')->insertGetId([
                    ...$fields, 'tenant_id' => $workspace->tenant_id, 'branch_id' => $workspace->branch_id, 'created_at' => now(),
                ]);
                $event = 'employee.created';
            } else {
                self::employees($workspace)->where('id', $id)->lockForUpdate()->firstOrFail();
                self::employees($workspace)->where('id', $id)->update($fields);
                $event = 'employee.updated';
            }
            AuditLog::append($event, 'employee', $id, $workspace->tenant_id, $actor->getKey(), ['branch_id' => $workspace->branch_id]);

            return $id;
        }, 3);
    }

    /** A worker who left stays in the books with everything that was paid; taking them back undoes it. */
    public static function setLeft(object $workspace, User $actor, int $id, bool $left): void
    {
        DB::transaction(function () use ($workspace, $actor, $id, $left): void {
            self::lock($workspace, $actor);
            $employee = self::employees($workspace)->where('id', $id)->lockForUpdate()->firstOrFail();
            if (($employee->left_on !== null) === $left) {
                return;
            }
            self::employees($workspace)->where('id', $id)->update(['left_on' => $left ? Cashbook::today() : null, 'updated_at' => now()]);
            AuditLog::append($left ? 'employee.left' : 'employee.returned', 'employee', $id, $workspace->tenant_id, $actor->getKey(), []);
        }, 3);
    }

    /** @param array<int, ?string> $marks a state for each worker; an empty one takes the mark away */
    public static function saveAttendance(object $workspace, User $actor, string $day, array $marks): void
    {
        DB::transaction(function () use ($workspace, $actor, $day, $marks): void {
            self::lock($workspace, $actor);
            $known = self::dayMarks($workspace, $day)->pluck('id')->flip();
            $changed = 0;
            foreach ($marks as $employee => $state) {
                abort_unless($known->has($employee), 404);
                $row = ['tenant_id' => $workspace->tenant_id, 'employee_id' => $employee, 'day' => $day];
                $before = DB::table('attendance')->where($row)->value('state');
                if ($before === $state) {
                    continue;
                }
                if ($state === null) {
                    DB::table('attendance')->where($row)->delete();
                } else {
                    DB::table('attendance')->updateOrInsert($row, [
                        'branch_id' => $workspace->branch_id, 'state' => $state, 'marked_by_user_id' => $actor->getKey(), 'updated_at' => now(),
                    ]);
                }
                $changed++;
            }
            if ($changed > 0) {
                AuditLog::append('attendance.saved', 'branch', (int) $workspace->branch_id, $workspace->tenant_id, $actor->getKey(), [
                    'day' => $day, 'workers' => $changed,
                ]);
            }
        }, 3);
    }

    /**
     * Money given ahead of the salary. It leaves the shop now, so it is an expense now.
     *
     * @param  array{amount: string, date: string, method: string, note?: ?string, idempotency_key: string, confirm_drawer?: bool}  $input
     */
    public static function giveAdvance(object $workspace, User $actor, int $employeeId, array $input): int
    {
        $amount = Money::decimal($input['amount']);
        if ($amount === '0.00') {
            throw ValidationException::withMessages(['amount' => __('payroll.positive_amount')]);
        }

        return DB::transaction(function () use ($workspace, $actor, $employeeId, $input, $amount): int {
            self::lock($workspace, $actor);
            $recorded = self::recorded($workspace, $input['idempotency_key'], $employeeId, self::ADVANCE);
            if ($recorded !== null) {
                if (Money::decimal((string) $recorded->amount) !== $amount) {
                    throw ValidationException::withMessages(['payroll' => __('payroll.changed_submission')]);
                }

                return (int) $recorded->id;
            }
            $employee = self::employees($workspace)->where('id', $employeeId)->lockForUpdate()->firstOrFail();
            if ($employee->left_on !== null) {
                throw ValidationException::withMessages(['payroll' => __('payroll.has_left')]);
            }
            $expense = self::spend($workspace, $actor, $input, $amount, __('payroll.expense_advance', ['name' => $employee->name]));

            return self::record($workspace, $actor, [
                'employee_id' => $employeeId, 'kind' => self::ADVANCE, 'month' => null, 'gross' => '0.00', 'bonus' => '0.00',
                'deduction' => '0.00', 'advance_adjusted' => '0.00', 'amount' => $amount, 'method' => $input['method'],
                'note' => $input['note'] ?? null, 'expense_id' => $expense, 'idempotency_key' => $input['idempotency_key'],
            ]);
        }, 3);
    }

    /**
     * A month's salary. What is handed over is the salary, plus any extra, less what is cut and what was already given
     * ahead. When the advance covers all of it, nothing is handed over and there is no expense: it was one already.
     *
     * @param  array{month: string, gross: string, bonus?: ?string, deduction?: ?string, advance_adjusted?: ?string, date: string, method: string, note?: ?string, idempotency_key: string, confirm_drawer?: bool}  $input
     */
    public static function paySalary(object $workspace, User $actor, int $employeeId, array $input): int
    {
        $gross = BigDecimal::of(Money::decimal($input['gross']));
        $bonus = BigDecimal::of(Money::decimal($input['bonus'] ?? '0'));
        $deduction = BigDecimal::of(Money::decimal($input['deduction'] ?? '0'));
        $adjusted = BigDecimal::of(Money::decimal($input['advance_adjusted'] ?? '0'));
        $earned = $gross->plus($bonus)->minus($deduction);
        if (! $earned->isPositive()) {
            throw ValidationException::withMessages(['deduction' => __('payroll.nothing_earned')]);
        }
        if ($adjusted->isGreaterThan($earned)) {
            throw ValidationException::withMessages(['advance_adjusted' => __('payroll.adjusted_more_than_salary')]);
        }
        $amount = (string) $earned->minus($adjusted)->toScale(2);

        return DB::transaction(function () use ($workspace, $actor, $employeeId, $input, $gross, $bonus, $deduction, $adjusted, $amount): int {
            self::lock($workspace, $actor);
            $recorded = self::recorded($workspace, $input['idempotency_key'], $employeeId, self::SALARY);
            if ($recorded !== null) {
                if (Money::decimal((string) $recorded->amount) !== $amount || substr((string) $recorded->month, 0, 10) !== $input['month']) {
                    throw ValidationException::withMessages(['payroll' => __('payroll.changed_submission')]);
                }

                return (int) $recorded->id;
            }
            $employee = self::employees($workspace)->where('id', $employeeId)->lockForUpdate()->firstOrFail();
            if (self::entries($workspace)->where('employee_id', $employeeId)->where('kind', self::SALARY)->where('month', $input['month'])
                ->whereNull('cancelled_at')->exists()) {
                throw ValidationException::withMessages(['month' => __('payroll.month_paid')]);
            }
            if ($adjusted->isGreaterThan(self::advances($workspace, $employeeId)[$employeeId] ?? '0')) {
                throw ValidationException::withMessages(['advance_adjusted' => __('payroll.adjusted_more_than_advance')]);
            }
            $expense = $amount === '0.00' ? null : self::spend($workspace, $actor, $input, $amount, __('payroll.expense_salary', [
                'name' => $employee->name, 'month' => CarbonImmutable::parse($input['month'])->format('m-Y'),
            ]));

            return self::record($workspace, $actor, [
                'employee_id' => $employeeId, 'kind' => self::SALARY, 'month' => $input['month'], 'gross' => (string) $gross,
                'bonus' => (string) $bonus, 'deduction' => (string) $deduction, 'advance_adjusted' => (string) $adjusted,
                'amount' => $amount, 'method' => $input['method'], 'note' => $input['note'] ?? null, 'expense_id' => $expense,
                'idempotency_key' => $input['idempotency_key'],
            ]);
        }, 3);
    }

    /**
     * Takes a wrong advance or salary back with a reason. Its expense is taken back with it, which puts the money back
     * in the cashbook.
     */
    public static function cancel(object $workspace, User $actor, int $id, string $reason): void
    {
        DB::transaction(function () use ($workspace, $actor, $id, $reason): void {
            self::lock($workspace, $actor);
            $entry = self::entries($workspace)->where('id', $id)->lockForUpdate()->firstOrFail();
            if ($entry->cancelled_at !== null) {
                return;
            }
            if ($entry->expense_id !== null) {
                // The expense cancels the entry itself, whichever page it is taken back from.
                ShopExpenses::reverse($workspace, $actor, (int) $entry->expense_id, $reason);

                return;
            }
            self::markCancelled($workspace, $actor, $entry);
        }, 3);
    }

    /**
     * Called inside the transaction that takes an expense back: the pay it recorded is cancelled with it. An advance
     * that a salary has already taken out cannot go until that salary is cancelled.
     */
    public static function expenseReversed(object $workspace, User $actor, int $expenseId): void
    {
        $entry = self::entries($workspace)->where('expense_id', $expenseId)->whereNull('cancelled_at')->lockForUpdate()->first();
        if ($entry !== null) {
            self::markCancelled($workspace, $actor, $entry);
        }
    }

    private static function markCancelled(object $workspace, User $actor, object $entry): void
    {
        if ($entry->kind === self::ADVANCE) {
            $left = self::advances($workspace, (int) $entry->employee_id)[$entry->employee_id] ?? '0';
            if (BigDecimal::of($left)->isLessThan((string) $entry->amount)) {
                throw ValidationException::withMessages(['reason' => __('payroll.advance_used')]);
            }
        }
        self::entries($workspace)->where('id', $entry->id)->update(['cancelled_at' => now()]);
        AuditLog::append('payroll.cancelled', 'payroll_entry', (int) $entry->id, $workspace->tenant_id, $actor->getKey(), [
            'kind' => $entry->kind, 'employee_id' => (int) $entry->employee_id,
        ]);
    }

    private static function lock(object $workspace, User $actor): void
    {
        SalesInvoices::lockWorkspace($workspace, $actor);
        abort_unless(ShopExpenses::canManage($actor, (int) $workspace->tenant_id), 403);
    }

    /** The entry an earlier press of the same button made, or null. */
    private static function recorded(object $workspace, string $key, int $employeeId, string $kind): ?object
    {
        $entry = DB::table('payroll_entries')->where('tenant_id', $workspace->tenant_id)->where('idempotency_key', $key)->first();
        if ($entry !== null && ((int) $entry->branch_id !== (int) $workspace->branch_id
            || (int) $entry->employee_id !== $employeeId || $entry->kind !== $kind)) {
            throw ValidationException::withMessages(['payroll' => __('payroll.changed_submission')]);
        }

        return $entry;
    }

    /** @param array{date: string, method: string, idempotency_key: string, confirm_drawer?: bool} $input */
    private static function spend(object $workspace, User $actor, array $input, string $amount, string $description): int
    {
        return ShopExpenses::post($workspace, $actor, [
            'branch_id' => (int) $workspace->branch_id, 'idempotency_key' => $input['idempotency_key'], 'category' => self::ACCOUNT,
            'description' => Str::limit($description, 250), 'expense_date' => $input['date'], 'amount' => $amount,
            'method' => $input['method'], 'confirm_drawer' => (bool) ($input['confirm_drawer'] ?? false),
        ]);
    }

    /** @param array<string, mixed> $fields */
    private static function record(object $workspace, User $actor, array $fields): int
    {
        $id = DB::table('payroll_entries')->insertGetId([
            ...$fields, 'tenant_id' => $workspace->tenant_id, 'branch_id' => $workspace->branch_id,
            'created_by_user_id' => $actor->getKey(), 'created_at' => now(),
        ]);
        AuditLog::append('payroll.'.$fields['kind'], 'payroll_entry', $id, $workspace->tenant_id, $actor->getKey(), [
            'employee_id' => $fields['employee_id'], 'amount' => $fields['amount'],
        ]);

        return $id;
    }
}
