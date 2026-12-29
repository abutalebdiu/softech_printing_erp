<?php

namespace Tests\Feature;

use App\Cashbook;
use App\Models\User;
use App\TenantRoles;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class CashShiftTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_sequential_shifts_count_cash_and_finalizing_the_day_seals_its_cash_entries(): void
    {
        $this->travelTo(Carbon::parse('2026-12-19 05:00:00', 'UTC'));
        [, $tenant, $branch] = $this->shop('shift-day');
        $this->withSession(['workspace_branch' => $branch]);
        $invoice = $this->invoice($tenant, $branch);
        $paymentUrl = route('invoices.receive', $invoice);
        $index = route('cash-shifts.index');
        $this->post($paymentUrl, $this->receipt('50.00'))->assertSessionHasNoErrors();
        $opening = $this->opening($branch, '১০০.০০');
        $this->post(route('cash-shifts.open'), $opening)->assertSessionHasNoErrors()->assertRedirect();
        $this->post(route('cash-shifts.open'), $opening)->assertSessionHasNoErrors()->assertRedirect();
        $this->post(route('cash-shifts.open'), $this->opening($branch, '101.00'))->assertSessionHasErrors('shift');
        $this->assertDatabaseCount('cash_shifts', 1);
        $first = DB::table('cash_shifts')->value('id');
        $cash = $this->receipt('20.00');
        $this->post($paymentUrl, $cash)->assertSessionHasNoErrors();
        $this->post($paymentUrl, $this->receipt('15.00', 'bkash'))->assertSessionHasNoErrors();
        $this->post(route('expenses.post'), $this->expense($branch, '5.75'))->assertSessionHasNoErrors();
        $this->get($index)->assertInertia(fn (AssertableInertia $page) => $page->where('active.totals.opening', '100.00')
            ->where('active.totals.received', '20.00')->where('active.totals.spent', '5.75')->where('active.totals.expected', '114.25')
            ->where('dayTotals.received', '70.00')->where('finalizeUrl', null));
        $dayUrl = route('cash-shifts.index', ['date' => Cashbook::today()], false);
        $this->put(route('language'), ['locale' => 'en', 'return_to' => $dayUrl])->assertRedirect($dayUrl);
        $this->from($index)->put(route('language'), ['locale' => 'bn', 'return_to' => '//example.test'])->assertRedirect($index);

        $close = route('cash-shifts.close', $first);
        $this->post($close, ['amount' => '114.00', 'expected' => '100.00'])->assertSessionHasErrors('shift');
        $this->post($close, ['amount' => '114.00', 'expected' => '114.25'])->assertSessionHasNoErrors()->assertRedirect();
        $this->post($close, ['amount' => '114.00', 'expected' => '114.25'])->assertSessionHasNoErrors()->assertRedirect();
        $this->post($close, ['amount' => '114.01', 'expected' => '114.25'])->assertSessionHasErrors('shift');
        $this->assertDatabaseHas('cash_shifts', ['id' => $first, 'open_slot' => null, 'expected_amount' => '114.25', 'counted_amount' => '114.00']);
        $this->get($index)->assertInertia(fn (AssertableInertia $page) => $page->where('history.data.0.difference', '-0.25'));
        $this->assertSame(2, DB::table('journal_entries')->where('cash_shift_id', $first)->count());
        $this->post($paymentUrl, $cash)->assertSessionHasNoErrors();
        $this->post($paymentUrl, $this->receipt('1.00'))->assertSessionHasErrors('payment');

        $this->post(route('cash-shifts.open'), $this->opening($branch, '114.00'))->assertSessionHasNoErrors();
        $second = DB::table('cash_shifts')->where('open_slot', 1)->value('id');
        $this->post(route('cash-shifts.finalize', $first))->assertSessionHasErrors('shift');
        $this->post($paymentUrl, $this->receipt('2.00'))->assertSessionHasNoErrors();
        $this->post(route('cash-shifts.close', $second), ['amount' => '116.00', 'expected' => '116.00'])->assertSessionHasNoErrors();
        $this->post(route('cash-shifts.finalize', $second))->assertSessionHasNoErrors()->assertRedirect();
        $this->post(route('cash-shifts.finalize', $second))->assertSessionHasNoErrors()->assertRedirect();
        $this->post(route('cash-shifts.open'), $this->opening($branch, '116.00'))->assertSessionHasErrors('shift');
        $this->post($paymentUrl, $this->receipt('1.00'))->assertSessionHasErrors('payment');
        $this->post(route('expenses.post'), $this->expense($branch, '1.00'))->assertSessionHasErrors('expense');
        $this->post($paymentUrl, $this->receipt('1.00', 'bank'))->assertSessionHasNoErrors();
        $this->assertDatabaseCount('payments', 5);
        $this->assertDatabaseCount('expenses', 1);
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'cash_day.finalized')->count());
        $this->assertSame(2, DB::table('audit_logs')->where('event_code', 'cash_shift.closed')->count());
        $this->get($index)->assertInertia(fn (AssertableInertia $page) => $page->where('openUrl', null)->where('finalizeUrl', null)
            ->where('dayTotals.received', '72.00')->where('dayTotals.spent', '5.75')->has('history.data', 2));
    }

    public function test_a_finalized_day_also_seals_the_days_before_it(): void
    {
        $this->travelTo(Carbon::parse('2026-12-19 05:00:00', 'UTC'));
        [, , $branch] = $this->shop('sealed-past');
        $this->withSession(['workspace_branch' => $branch]);
        $this->post(route('cash-shifts.open'), $this->opening($branch, '100.00'))->assertSessionHasNoErrors();
        $shift = DB::table('cash_shifts')->value('id');
        $this->post(route('cash-shifts.close', $shift), ['amount' => '100.00', 'expected' => '100.00'])->assertSessionHasNoErrors();
        $this->post(route('cash-shifts.finalize', $shift))->assertSessionHasNoErrors();

        $url = route('expenses.post');
        // The day before had no shift, yet cash dated there would move the opening balance of the finalized day.
        $this->post($url, $this->expense($branch, '500.00', '2026-12-18'))->assertSessionHasErrors('expense');
        $this->assertDatabaseCount('expenses', 0);
        $this->assertDatabaseCount('journal_entries', 0);
        $this->post($url, [...$this->expense($branch, '500.00', '2026-12-18'), 'method' => 'owner'])->assertSessionHasNoErrors();

        $this->travelTo(Carbon::parse('2026-12-20 05:00:00', 'UTC'));
        $this->post($url, $this->expense($branch, '5.00'))->assertSessionHasNoErrors();
    }

    public function test_previous_day_shift_is_closed_with_its_own_movements_across_dhaka_midnight(): void
    {
        $this->travelTo(Carbon::parse('2026-12-19 17:59:59', 'UTC'));
        [, $tenant, $branch] = $this->shop('shift-midnight');
        $this->withSession(['workspace_branch' => $branch]);
        $invoice = $this->invoice($tenant, $branch);
        $url = route('invoices.receive', $invoice);
        $this->post(route('cash-shifts.open'), $this->opening($branch, '0'))->assertSessionHasNoErrors();
        $this->post($url, $this->receipt('8.00'))->assertSessionHasNoErrors();
        $first = DB::table('cash_shifts')->value('id');

        $this->travelTo(Carbon::parse('2026-12-19 18:00:00', 'UTC'));
        $this->post($url, $this->receipt('1.00'))->assertSessionHasErrors('payment');
        $this->get(route('cash-shifts.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('date', '2026-12-19')
            ->where('today', '2026-12-20')->where('active.totals.expected', '8.00'));
        $this->post(route('expenses.post'), $this->expense($branch, '2.00', '2026-12-19'))->assertSessionHasNoErrors();
        $this->post(route('cash-shifts.close', $first), ['amount' => '6.00', 'expected' => '6.00'])->assertSessionHasNoErrors();
        $this->post(route('cash-shifts.finalize', $first))->assertSessionHasNoErrors();
        $this->post(route('expenses.post'), $this->expense($branch, '1.00', '2026-12-19'))->assertSessionHasErrors('expense');
        $this->post(route('cash-shifts.open'), $this->opening($branch, '6.00'))->assertSessionHasNoErrors();
        $this->post($url, $this->receipt('1.00'))->assertSessionHasNoErrors();
        $this->get(route('cash-shifts.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('date', '2026-12-20')
            ->where('active.totals.expected', '7.00')->where('dayTotals.received', '1.00'));
        $this->assertSame(2, DB::table('journal_entries')->where('cash_shift_id', $first)->count());
    }

    public function test_only_the_cashier_or_a_supervisor_can_close_and_branch_scope_is_enforced(): void
    {
        $url = route('cash-shifts.index');
        $this->get($url)->assertRedirect(route('login'));
        [$owner, $tenant, $branch] = $this->shop('shift-permission', []);
        $this->withSession(['workspace_branch' => $branch])->get($url)->assertForbidden();
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M13']])]);
        $cashier = $this->cashier($tenant, $branch);
        $otherCashier = $this->cashier($tenant, $branch);
        $this->actingAs($cashier)->post(route('cash-shifts.open'), $this->opening($branch, '7.00'))->assertSessionHasNoErrors();
        $first = DB::table('cash_shifts')->value('id');
        $close = route('cash-shifts.close', $first);
        $count = ['amount' => '7.00', 'expected' => '7.00'];
        $this->actingAs($otherCashier)->get($url)->assertInertia(fn (AssertableInertia $page) => $page->where('active.closeUrl', null));
        $this->post($close, $count)->assertForbidden();
        $this->actingAs($cashier)->post($close, $count)->assertSessionHasNoErrors();
        $this->post(route('cash-shifts.finalize', $first))->assertForbidden();
        $secondBranch = $this->otherBranch($tenant);
        $this->actingAs($owner)->withSession(['workspace_branch' => $secondBranch])->post($close, $count)->assertNotFound();
        $this->post(route('cash-shifts.open'), $this->opening($branch, '7.00'))->assertSessionHasErrors('branch_id');
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page->where('active', null)->has('history.data', 0));
        $this->withSession(['workspace_branch' => $branch])->post(route('cash-shifts.finalize', $first))->assertSessionHasNoErrors();
    }

    public function test_database_rejects_a_cash_shift_reference_across_branches(): void
    {
        [, $tenant, $branch] = $this->shop('shift-foreign');
        $this->withSession(['workspace_branch' => $branch])->post(route('cash-shifts.open'), $this->opening($branch, '7.00'))->assertSessionHasNoErrors();
        $shift = DB::table('cash_shifts')->value('id');
        $other = $this->otherBranch($tenant);
        $this->expectException(QueryException::class);
        DB::table('journal_entries')->insert([
            'tenant_id' => $tenant, 'branch_id' => $other, 'cash_shift_id' => $shift, 'entry_no' => 'CROSS-SHIFT',
            'source_type' => 'payment', 'source_ref' => '1', 'posted_at' => now(), 'idempotency_key' => 'cross-shift-fixture',
        ]);
    }

    public function test_cash_refund_counts_as_money_out_of_the_current_shift(): void
    {
        $this->travelTo(Carbon::parse('2026-12-19 05:00:00', 'UTC'));
        [, $tenant, $branch] = $this->shop('shift-refund');
        $this->withSession(['workspace_branch' => $branch]);
        $invoice = $this->invoice($tenant, $branch);
        $this->post(route('invoices.receive', $invoice), $this->receipt('10.00'))->assertSessionHasNoErrors();
        $receipt = DB::table('payments')->value('id');
        $this->post(route('cash-shifts.open'), $this->opening($branch, '100.00'))->assertSessionHasNoErrors();
        $shift = DB::table('cash_shifts')->value('id');
        $post = route('invoices.refund.post', [$invoice, $receipt]);
        $refund = ['amount' => '2.75', 'idempotency_key' => Str::uuid()->toString()];

        $this->post($post, [...$refund, 'reference' => 'CASH-REF'])->assertSessionHasErrors('reference');
        $this->post($post, $refund)->assertSessionHasNoErrors();
        $this->assertDatabaseHas('journal_entries', ['source_type' => 'refund', 'cash_shift_id' => $shift]);
        $this->get(route('cash-shifts.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('active.totals.received', '0.00')->where('active.totals.spent', '2.75')->where('active.totals.expected', '97.25'));
        $this->get(route('cashbook.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('entries.data.0.type', 'refund')->where('entries.data.0.direction', 'out')->where('entries.data.0.amount', '2.75')
            ->where('totals.received', '10.00')->where('totals.spent', '2.75'));
        $this->post(route('cash-shifts.close', $shift), ['amount' => '97.25', 'expected' => '97.25'])->assertSessionHasNoErrors();
        $this->post(route('cash-shifts.finalize', $shift))->assertSessionHasNoErrors();
        $this->post($post, $refund)->assertSessionHasNoErrors();
        $this->post($post, [...$refund, 'idempotency_key' => Str::uuid()->toString()])->assertSessionHasErrors('refund');
        $this->assertDatabaseCount('payments', 2);
    }

    public function test_a_cash_expense_bigger_than_the_drawer_is_confirmed_first_or_paid_with_the_owners_money(): void
    {
        $this->travelTo(Carbon::parse('2026-12-19 05:00:00', 'UTC'));
        [, $tenant, $branch] = $this->shop('shift-drawer');
        $this->withSession(['workspace_branch' => $branch]);
        $url = route('expenses.post');
        // No shift is open on that day, so there is no drawer count to compare with.
        $this->post($url, $this->expense($branch, '30.00', '2026-12-18'))->assertSessionHasNoErrors();
        $this->post(route('cash-shifts.open'), $this->opening($branch, '100.00'))->assertSessionHasNoErrors();
        $this->post($url, $this->expense($branch, '40.00'))->assertSessionHasNoErrors();

        $big = $this->expense($branch, '60.01');
        $this->post($url, $big)->assertRedirect(route('expenses.create'))->assertSessionHasErrors(['drawer' => '60.00']);
        $this->assertDatabaseCount('expenses', 2);
        $this->assertDatabaseCount('journal_entries', 2);
        $this->post($url, [...$big, 'confirm_drawer' => true])->assertSessionHasNoErrors();
        $this->post($url, $big)->assertSessionHasNoErrors();
        $this->assertDatabaseCount('expenses', 3);
        $this->get(route('cash-shifts.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('active.totals.spent', '100.01')->where('active.totals.expected', '-0.01'));

        $owner = [...$this->expense($branch, '500.00'), 'method' => 'owner'];
        $this->post($url, $owner)->assertSessionHasNoErrors();
        $expense = DB::table('expenses')->where('idempotency_key', $owner['idempotency_key'])->first();
        $account = DB::table('accounts')->where('tenant_id', $tenant)->where('code', '3000')->first();
        $this->assertSame('equity', $account->account_type);
        $this->assertDatabaseHas('journal_lines', ['journal_entry_id' => $expense->journal_entry_id, 'account_id' => $account->id, 'credit' => '500.00']);
        $this->assertDatabaseHas('journal_entries', ['id' => $expense->journal_entry_id, 'cash_shift_id' => null]);
        $this->get(route('cash-shifts.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('active.totals.expected', '-0.01'));
        $this->get(route('cashbook.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('totals.spent', '100.01')->has('entries.data', 2));
        $this->get(route('reports.income-expense'))->assertInertia(fn (AssertableInertia $page) => $page->where('totals.expense', '630.01'));

        $this->post(route('expenses.reverse.post', $expense->id), ['reason' => 'Entered twice'])->assertSessionHasNoErrors();
        $this->get(route('cashbook.index'))->assertInertia(fn (AssertableInertia $page) => $page->has('entries.data', 2));
        $this->get(route('reports.income-expense'))->assertInertia(fn (AssertableInertia $page) => $page->where('totals.expense', '130.01'));
    }

    private function opening(int $branch, string $amount): array
    {
        return ['branch_id' => $branch, 'date' => Cashbook::today(), 'amount' => $amount, 'idempotency_key' => Str::uuid()->toString()];
    }

    private function receipt(string $amount, string $method = 'cash'): array
    {
        return ['amount' => $amount, 'method' => $method, 'reference' => $method === 'cash' ? null : 'SHIFT-TEST', 'idempotency_key' => Str::uuid()->toString()];
    }

    private function expense(int $branch, string $amount, ?string $date = null): array
    {
        return ['branch_id' => $branch, 'idempotency_key' => Str::uuid()->toString(), 'category' => '5100', 'description' => 'Synthetic supplies',
            'expense_date' => $date ?? Cashbook::today(), 'amount' => $amount, 'method' => 'cash'];
    }

    private function invoice(int $tenant, int $branch): int
    {
        return DB::table('invoices')->insertGetId([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'invoice_no' => 'INV-00000001', 'state' => 'posted', 'issued_at' => now(),
            'subtotal' => '500.00', 'discount' => '0.00', 'tax' => '0.00', 'total' => '500.00', 'currency' => 'BDT',
        ]);
    }

    /** @return array{User, int, int} */
    private function shop(string $slug, array $modules = ['M13']): array
    {
        $owner = User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertSessionHasNoErrors()->assertRedirect();
        $tenant = DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = DB::table('branches')->where('tenant_id', $tenant)->value('id');
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00', 'term_days' => 30,
            'branch_limit' => 2, 'staff_limit' => 3, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(3),
            'terms_snapshot' => json_encode(['modules' => $modules]), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return [$owner, $tenant, $branch];
    }

    private function cashier(int $tenant, int $branch): User
    {
        $user = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $user->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, 'cashier');

        return $user;
    }

    private function otherBranch(int $tenant): int
    {
        return DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
    }
}
