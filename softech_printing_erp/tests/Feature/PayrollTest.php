<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

/** A shop's workers: attendance, advances and salary, which reach the expenses and the cashbook by themselves. */
class PayrollTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        // Midday in Dhaka.
        $this->travelTo(Carbon::parse('2026-12-20 06:00:00', 'UTC'));
    }

    public function test_a_salary_takes_the_advance_out_and_both_reach_the_expenses_and_the_cashbook(): void
    {
        [$tenant, $branch] = $this->shop('pay-day');
        $employee = $this->employee(['monthly_salary' => '১২০০০']);

        $this->post(route('payroll.advance', $employee), $this->money(['amount' => '2000']))->assertSessionHasNoErrors();
        $input = $this->salary(['gross' => '12000', 'bonus' => '500', 'deduction' => '400', 'advance_adjusted' => '2000']);
        $this->post(route('payroll.salary', $employee), $input)->assertSessionHasNoErrors();
        // The same press sent twice pays once.
        $this->post(route('payroll.salary', $employee), $input)->assertSessionHasNoErrors();

        $this->assertDatabaseCount('payroll_entries', 2);
        $this->assertDatabaseHas('payroll_entries', ['kind' => 'salary', 'amount' => '10100.00', 'advance_adjusted' => '2000.00']);
        $this->assertSame(['2000.00', '10100.00'], DB::table('expenses')->orderBy('id')->pluck('amount')->map(fn ($amount) => number_format((float) $amount, 2, '.', ''))->all());
        $this->assertDatabaseHas('accounts', ['tenant_id' => $tenant, 'code' => '5600', 'account_type' => 'expense']);
        $this->get(route('cashbook.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('totals.spent', '12100.00')->where('entries.data.0.description', 'বেতন: রহিম (12-2026)'));
        $this->get(route('payroll.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('employees.0.paid', true)->where('employees.0.advance', '0.00')->where('employees.0.salary', '12000.00'));
        // A month is paid once.
        $this->post(route('payroll.salary', $employee), $this->salary(['gross' => '12000']))->assertSessionHasErrors('month');
    }

    public function test_the_amounts_must_add_up(): void
    {
        $this->shop('pay-wrong');
        $employee = $this->employee();
        $this->post(route('payroll.advance', $employee), $this->money(['amount' => '0']))->assertSessionHasErrors('amount');
        $this->post(route('payroll.salary', $employee), $this->salary(['gross' => '100', 'deduction' => '100']))->assertSessionHasErrors('deduction');
        $this->post(route('payroll.salary', $employee), $this->salary(['gross' => '100', 'advance_adjusted' => '101']))->assertSessionHasErrors('advance_adjusted');
        $this->post(route('payroll.salary', $employee), $this->salary(['gross' => '100', 'advance_adjusted' => '50']))->assertSessionHasErrors('advance_adjusted');
        $this->post(route('payroll.salary', $employee), $this->salary(['month' => '2027-01-01']))->assertSessionHasErrors('month');
        $this->assertDatabaseCount('payroll_entries', 0);
        $this->assertDatabaseCount('expenses', 0);
    }

    public function test_a_salary_covered_by_the_advance_pays_nothing_and_cancelling_goes_back_in_order(): void
    {
        [, $branch] = $this->shop('pay-covered');
        $employee = $this->employee();
        $this->post(route('payroll.advance', $employee), $this->money(['amount' => '5000']))->assertSessionHasNoErrors();
        $this->post(route('payroll.salary', $employee), $this->salary(['gross' => '3000', 'advance_adjusted' => '3000']))->assertSessionHasNoErrors();
        $this->assertDatabaseCount('expenses', 1);
        $advance = DB::table('payroll_entries')->where('kind', 'advance')->first();
        $salary = DB::table('payroll_entries')->where('kind', 'salary')->first();

        // The advance has been taken out of a salary, from neither page can it go first.
        $this->post(route('payroll.cancel', $advance->id), ['reason' => 'ভুল'])->assertSessionHasErrors('reason');
        $this->post(route('expenses.reverse.post', $advance->expense_id), ['reason' => 'ভুল'])->assertSessionHasErrors('reason');
        $this->assertDatabaseHas('expenses', ['id' => $advance->expense_id, 'state' => 'posted']);

        $this->post(route('payroll.cancel', $salary->id), [])->assertSessionHasErrors('reason');
        $this->post(route('payroll.cancel', $salary->id), ['reason' => 'ভুল'])->assertSessionHasNoErrors();
        // Taken back from the expense list, the advance is cancelled with its expense.
        $this->post(route('expenses.reverse.post', $advance->expense_id), ['reason' => 'ভুল'])->assertSessionHasNoErrors();

        $this->assertSame(0, DB::table('payroll_entries')->whereNull('cancelled_at')->count());
        $this->get(route('cashbook.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('totals.closing', '0.00'));
        $this->get(route('payroll.employees.show', $employee))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('advance', '0.00')->has('entries', 2)->where('entries.0.cancelUrl', null)->where('paidMonths', []));
    }

    public function test_attendance_is_marked_by_day_and_suggests_what_to_cut(): void
    {
        $this->shop('pay-attendance');
        $employee = $this->employee(['monthly_salary' => '9000']);

        foreach (['2026-12-01' => 'absent', '2026-12-02' => 'half', '2026-12-03' => 'leave', '2026-12-20' => 'present'] as $day => $state) {
            $this->put(route('payroll.attendance.save'), ['date' => $day, 'marks' => [$employee => $state]])->assertSessionHasNoErrors();
        }
        $this->put(route('payroll.attendance.save'), ['date' => '2026-12-21', 'marks' => [$employee => 'present']])->assertSessionHasErrors('date');
        $this->put(route('payroll.attendance.save'), ['date' => '2026-12-20', 'marks' => [999999 => 'present']])->assertNotFound();

        $this->get(route('payroll.attendance'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('marks.0.state', 'present')->where('marks.0.days.absent', 1)->where('marks.0.days.half', 1)->where('marks.0.days.leave', 1));
        // A day and a half of a thirtieth of the salary.
        $this->get(route('payroll.employees.show', $employee))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('month', '2026-12-01')->where('deduction', '450.00'));

        // An empty mark takes it away.
        $this->put(route('payroll.attendance.save'), ['date' => '2026-12-20', 'marks' => [$employee => '']])->assertSessionHasNoErrors();
        $this->assertDatabaseMissing('attendance', ['day' => '2026-12-20']);
    }

    public function test_only_those_who_may_record_expenses_reach_the_payroll_of_their_own_shop(): void
    {
        [$tenant, $branch] = $this->shop('pay-guarded');
        $employee = $this->employee();
        $cashier = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'user_id' => $cashier->id, 'branch_id' => $branch, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($cashier, $tenant, 'cashier');
        $this->actingAs($cashier)->withSession(['workspace_branch' => $branch]);
        $this->get(route('payroll.index'))->assertForbidden();
        $this->post(route('payroll.advance', $employee), $this->money(['amount' => '10']))->assertForbidden();

        $this->flushSession();
        [, $other] = $this->shop('pay-elsewhere');
        $this->get(route('payroll.employees.show', $employee))->assertNotFound();
        $this->post(route('payroll.advance', $employee), $this->money(['amount' => '10']))->assertNotFound();
        $this->assertDatabaseCount('payroll_entries', 0);
    }

    public function test_a_worker_who_left_keeps_their_history_and_gets_no_advance(): void
    {
        $this->shop('pay-left');
        $employee = $this->employee();
        $this->post(route('payroll.employees.state', [$employee, 'left']))->assertSessionHasNoErrors();
        $this->post(route('payroll.advance', $employee), $this->money(['amount' => '10']))->assertSessionHasErrors('payroll');
        // What is owed for the last month can still be paid.
        $this->post(route('payroll.salary', $employee), $this->salary(['gross' => '100']))->assertSessionHasNoErrors();
        $this->get(route('payroll.index'))->assertInertia(fn (AssertableInertia $page) => $page->has('employees', 0));
        $this->get(route('payroll.index', ['show' => 'left']))->assertInertia(fn (AssertableInertia $page) => $page->has('employees', 1));
    }

    /** @return array{int, int} */
    private function shop(string $slug): array
    {
        auth()->guard('web')->logout();
        $owner = User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertSessionHasNoErrors();
        $tenant = (int) DB::table('tenants')->where('slug', $slug)->value('id');
        $branch = (int) DB::table('branches')->where('tenant_id', $tenant)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00', 'term_days' => 30,
            'branch_limit' => 2, 'staff_limit' => 5, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(20),
            'terms_snapshot' => json_encode(['modules' => ['M12', 'M13']]), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $branch]);

        return [$tenant, $branch];
    }

    /** @param array<string, mixed> $changes */
    private function employee(array $changes = []): int
    {
        $this->post(route('payroll.employees.store'), ['name' => 'রহিম', 'monthly_salary' => '10000', ...$changes])->assertSessionHasNoErrors();

        return (int) DB::table('employees')->max('id');
    }

    /** @param array<string, mixed> $changes @return array<string, mixed> */
    private function money(array $changes = []): array
    {
        return ['date' => '2026-12-20', 'method' => 'cash', 'idempotency_key' => Str::uuid()->toString(), ...$changes];
    }

    /** @param array<string, mixed> $changes @return array<string, mixed> */
    private function salary(array $changes = []): array
    {
        return $this->money(['month' => '2026-12-01', 'gross' => '10000', ...$changes]);
    }
}
