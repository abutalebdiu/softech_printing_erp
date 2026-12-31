<?php

namespace App\Http\Controllers;

use App\Cashbook;
use App\Http\Requests\GiveAdvanceRequest;
use App\Http\Requests\PaySalaryRequest;
use App\Http\Requests\SaveAttendanceRequest;
use App\Http\Requests\SaveEmployeeRequest;
use App\Money;
use App\Payroll;
use App\ShopExpenses;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/** Workers, their attendance, advances and salaries, for the selected branch. */
class PayrollController extends Controller
{
    /** The most payments a worker's page lists. */
    private const HISTORY = 60;

    public function index(Request $request): Response
    {
        $workspace = $this->payrollWorkspace($request);
        $left = $request->query('show') === 'left';
        $month = Payroll::months()[0];
        $advances = Payroll::advances($workspace);
        $paid = Payroll::entries($workspace)->where('kind', Payroll::SALARY)->where('month', $month)->whereNull('cancelled_at')
            ->pluck('employee_id')->flip();
        $employees = Payroll::employees($workspace)
            ->when($left, fn (Builder $query) => $query->whereNotNull('left_on'), fn (Builder $query) => $query->whereNull('left_on'))
            ->orderBy('name')->orderBy('id')->get();

        return Inertia::render('Payroll', [
            'shop' => $this->shop($workspace), 'month' => $month, 'showingLeft' => $left,
            'employees' => $employees->map(fn (object $employee): array => [
                'id' => (int) $employee->id, 'name' => $employee->name, 'designation' => $employee->designation, 'phone' => $employee->phone,
                'salary' => Money::decimal((string) $employee->monthly_salary), 'advance' => $advances[$employee->id] ?? '0.00',
                'paid' => $paid->has($employee->id), 'url' => route('payroll.employees.show', $employee->id),
                'editUrl' => route('payroll.employees.edit', $employee->id),
            ]),
            'indexUrl' => route('payroll.index'), 'createUrl' => route('payroll.employees.create'), 'attendanceUrl' => route('payroll.attendance'),
        ]);
    }

    public function attendance(Request $request): Response|RedirectResponse
    {
        $workspace = $this->payrollWorkspace($request);
        $today = Cashbook::today();
        $date = $request->query('date', $today);
        $validator = Cashbook::dateValidator($date);
        if ($validator->fails()) {
            return to_route('payroll.attendance')->withErrors($validator);
        }
        $month = CarbonImmutable::parse($date)->startOfMonth()->toDateString();
        $counts = Payroll::monthAttendance($workspace, $month);
        $blank = array_fill_keys(Payroll::STATES, 0);
        $marks = Payroll::dayMarks($workspace, $date);

        return Inertia::render('PayrollAttendance', [
            'shop' => $this->shop($workspace), 'date' => $date, 'today' => $today, 'month' => $month,
            'marks' => $marks->map(fn (object $row): array => [
                'id' => (int) $row->id, 'name' => $row->name, 'designation' => $row->designation, 'state' => $row->state,
                'days' => $counts[$row->id] ?? $blank,
            ]),
            'indexUrl' => route('payroll.index'), 'attendanceUrl' => route('payroll.attendance'), 'saveUrl' => route('payroll.attendance.save'),
        ]);
    }

    public function saveAttendance(SaveAttendanceRequest $request): RedirectResponse
    {
        $date = $request->validated('date');
        Payroll::saveAttendance($request->attributes->get('salesWorkspace'), $request->user(), $date, $request->validated('marks'));

        return to_route('payroll.attendance', ['date' => $date])->with('status', __('payroll.attendance_saved'));
    }

    public function employeeForm(Request $request): Response
    {
        $workspace = $this->payrollWorkspace($request);
        $id = $request->route('employee');
        $employee = $id === null ? null : Payroll::employees($workspace)->where('id', $id)->firstOrFail();

        return Inertia::render('PayrollEmployeeForm', [
            'shop' => $this->shop($workspace), 'today' => Cashbook::today(),
            'employee' => $employee === null ? null : [
                'name' => $employee->name, 'phone' => $employee->phone, 'designation' => $employee->designation,
                'monthly_salary' => Money::decimal((string) $employee->monthly_salary), 'joined_on' => $employee->joined_on,
                'left' => $employee->left_on !== null,
            ],
            'saveUrl' => $id === null ? route('payroll.employees.store') : route('payroll.employees.update', $id),
            'stateUrl' => $id === null ? null : route('payroll.employees.state', [$id, $employee->left_on === null ? 'left' : 'return']),
            'indexUrl' => route('payroll.index'),
        ]);
    }

    public function saveEmployee(SaveEmployeeRequest $request): RedirectResponse
    {
        $id = $request->route('employee');
        $id = Payroll::saveEmployee($request->attributes->get('salesWorkspace'), $request->user(), $request->validated(), $id === null ? null : (int) $id);

        return to_route('payroll.employees.show', $id)->with('status', __('payroll.employee_saved'));
    }

    public function state(Request $request, int $employee, string $action): RedirectResponse
    {
        Payroll::setLeft($this->payrollWorkspace($request), $request->user(), $employee, $action === 'left');

        return to_route('payroll.index')->with('status', __($action === 'left' ? 'payroll.marked_left' : 'payroll.taken_back'));
    }

    /** One worker: what to pay now, and what was paid before. */
    public function show(Request $request, int $employee): Response
    {
        $workspace = $this->payrollWorkspace($request);
        $record = Payroll::employees($workspace)->where('id', $employee)->firstOrFail();
        $salary = Money::decimal((string) $record->monthly_salary);
        $months = Payroll::months();
        $paidMonths = Payroll::entries($workspace)->where('employee_id', $employee)->where('kind', Payroll::SALARY)->whereNull('cancelled_at')
            ->pluck('month')->map(fn (string $month): string => substr($month, 0, 10))->all();
        $month = $request->query('month');
        if (! is_string($month) || ! in_array($month, $months, true)) {
            $month = $this->dueMonth($months, $paidMonths, $record);
        }
        $days = Payroll::monthAttendance($workspace, $month, $employee)[$employee] ?? null;
        $entries = Payroll::entries($workspace)->where('payroll_entries.employee_id', $employee)
            ->leftJoin('expenses', function (JoinClause $join): void {
                $join->on('expenses.tenant_id', '=', 'payroll_entries.tenant_id')->on('expenses.id', '=', 'payroll_entries.expense_id');
            })->orderByDesc('payroll_entries.id')->limit(self::HISTORY)->get(['payroll_entries.*', 'expenses.expense_date']);

        return Inertia::render('PayrollEmployee', [
            'shop' => $this->shop($workspace), 'today' => Cashbook::today(),
            'employee' => [
                'name' => $record->name, 'designation' => $record->designation, 'phone' => $record->phone, 'salary' => $salary,
                'joinedOn' => $record->joined_on, 'leftOn' => $record->left_on,
            ],
            'advance' => Payroll::advances($workspace, $employee)[$employee] ?? '0.00',
            'months' => $months, 'paidMonths' => array_values(array_intersect($months, $paidMonths)), 'month' => $month,
            'days' => $days, 'deduction' => Payroll::suggestedDeduction($salary, $days),
            'entries' => $entries->map(fn (object $entry): array => [
                'id' => (int) $entry->id, 'kind' => $entry->kind, 'month' => $entry->month === null ? null : substr((string) $entry->month, 0, 10),
                'date' => $entry->expense_date === null
                    ? CarbonImmutable::parse($entry->created_at, 'UTC')->setTimezone(Cashbook::TIMEZONE)->toDateString()
                    : substr((string) $entry->expense_date, 0, 10),
                'gross' => Money::decimal((string) $entry->gross), 'bonus' => Money::decimal((string) $entry->bonus),
                'deduction' => Money::decimal((string) $entry->deduction), 'adjusted' => Money::decimal((string) $entry->advance_adjusted),
                'amount' => Money::decimal((string) $entry->amount), 'method' => $entry->method, 'note' => $entry->note,
                'cancelUrl' => $entry->cancelled_at === null ? route('payroll.cancel', $entry->id) : null,
            ]),
            // A new key for each visit, so that one press pays once.
            'advanceKey' => Str::uuid()->toString(), 'salaryKey' => Str::uuid()->toString(),
            'indexUrl' => route('payroll.index'), 'pageUrl' => route('payroll.employees.show', $employee),
            'editUrl' => route('payroll.employees.edit', $employee), 'advanceUrl' => route('payroll.advance', $employee),
            'salaryUrl' => route('payroll.salary', $employee),
        ]);
    }

    public function advance(GiveAdvanceRequest $request, int $employee): RedirectResponse
    {
        return $this->pay($employee, fn () => Payroll::giveAdvance($request->attributes->get('salesWorkspace'), $request->user(), $employee,
            $request->validated()), 'payroll.advance_given');
    }

    public function salary(PaySalaryRequest $request, int $employee): RedirectResponse
    {
        return $this->pay($employee, fn () => Payroll::paySalary($request->attributes->get('salesWorkspace'), $request->user(), $employee,
            $request->validated()), 'payroll.salary_paid');
    }

    public function cancel(Request $request, int $entry): RedirectResponse
    {
        $workspace = $this->payrollWorkspace($request);
        $employee = (int) Payroll::entries($workspace)->where('id', $entry)->firstOrFail(['employee_id'])->employee_id;
        $reason = $request->input('reason');
        if (! is_string($reason) || trim($reason) === '' || mb_strlen($reason) > 255) {
            return to_route('payroll.employees.show', $employee)->withErrors(['reason' => __('payroll.reason_needed')]);
        }

        return $this->pay($employee, fn () => Payroll::cancel($workspace, $request->user(), $entry, trim($reason)), 'payroll.cancelled');
    }

    /** Runs a change to a worker's money and goes back to their page, with its errors when it was refused. */
    private function pay(int $employee, callable $change, string $done): RedirectResponse
    {
        try {
            $change();
        } catch (ValidationException $error) {
            return to_route('payroll.employees.show', $employee)->withErrors($error->errors());
        }

        return to_route('payroll.employees.show', $employee)->with('status', __($done));
    }

    /**
     * The month a salary is most likely being paid for: last month in the first days of a month, while it is still unpaid,
     * and otherwise this one.
     *
     * @param  list<string>  $months
     * @param  list<string>  $paid
     */
    private function dueMonth(array $months, array $paid, object $employee): string
    {
        [$current, $previous] = $months;
        $since = substr((string) ($employee->joined_on ?? $employee->created_at), 0, 7);
        $early = (int) substr(Cashbook::today(), 8, 2) <= 10;

        return $early && $since <= substr($previous, 0, 7) && ! in_array($previous, $paid, true) ? $previous : $current;
    }

    private function payrollWorkspace(Request $request): object
    {
        $workspace = $request->attributes->get('salesWorkspace');
        abort_unless(ShopExpenses::canManage($request->user(), $workspace->tenant_id), 403);

        return $workspace;
    }

    /** @return array{name_bn: string, name_en: ?string, branch_bn: string, branch_en: ?string} */
    private function shop(object $workspace): array
    {
        return ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en, 'branch_bn' => $workspace->branch_bn, 'branch_en' => $workspace->branch_en];
    }
}
