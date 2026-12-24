<?php

namespace Tests\Feature;

use App\Cashbook;
use App\Models\User;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class ShopExpenseTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_cash_expenses_post_one_balanced_entry_and_are_visible_in_the_cashbook(): void
    {
        [$tenant, $branch] = $this->shop('expense-ledger');
        $this->withSession(['workspace_branch' => $branch]);
        $input = $this->expense($branch, ['amount' => '১৫.৪৫', 'description' => 'Synthetic expense item']);

        $this->get(route('expenses.create'))->assertInertia(fn (AssertableInertia $page) => $page->where('branchId', $branch)->has('categories', 6));
        $this->post(route('expenses.post'), $input)->assertSessionHasNoErrors()->assertRedirect(route('expenses.index'));
        $this->post(route('expenses.post'), [...$input, 'amount' => '15.45'])->assertSessionHasNoErrors()->assertRedirect(route('expenses.index'));
        $this->post(route('expenses.post'), [...$input, 'amount' => '15.46'])->assertSessionHasErrors('expense');
        $this->assertDatabaseCount('expenses', 1);
        $this->assertDatabaseCount('journal_entries', 1);
        $this->assertDatabaseCount('journal_lines', 2);
        $expense = DB::table('expenses')->first();
        $this->assertDatabaseHas('expenses', ['tenant_id' => $tenant, 'branch_id' => $branch, 'amount' => '15.45', 'state' => 'posted']);
        $this->assertDatabaseHas('journal_entries', ['id' => $expense->journal_entry_id, 'source_type' => 'expense', 'source_ref' => (string) $expense->id]);
        $this->assertDatabaseHas('journal_lines', ['journal_entry_id' => $expense->journal_entry_id, 'account_id' => $expense->account_id, 'debit' => '15.45', 'credit' => '0.00']);
        $cash = DB::table('accounts')->where('tenant_id', $tenant)->where('code', '1000')->value('id');
        $this->assertDatabaseHas('journal_lines', ['journal_entry_id' => $expense->journal_entry_id, 'account_id' => $cash, 'debit' => '0.00', 'credit' => '15.45']);
        $events = DB::table('audit_logs')->where('event_code', 'expense.posted')->pluck('changes');
        $this->assertCount(1, $events);
        $this->assertStringNotContainsString('Synthetic expense item', $events->first());
        $this->get(route('expenses.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('records.data.0.amount', '15.45')->where('records.data.0.category.name_en', 'Supplies'));
        $this->get(route('cashbook.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('date', $input['expense_date'])
            ->where('totals.opening', '0.00')->where('totals.spent', '15.45')->where('totals.closing', '-15.45')
            ->where('entries.data.0.direction', 'out')->where('entries.data.0.description', 'Synthetic expense item'));
    }

    public function test_cashbook_uses_dhaka_dates_and_counts_cash_ledger_lines_only(): void
    {
        $this->travelTo(Carbon::parse('2026-12-19 17:59:59', 'UTC'));
        [$tenant, $branch] = $this->shop('expense-boundary');
        $this->withSession(['workspace_branch' => $branch]);
        $invoice = DB::table('invoices')->insertGetId([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'invoice_no' => 'INV-00000001', 'state' => 'posted', 'issued_at' => now(),
            'subtotal' => '500.00', 'discount' => '0.00', 'tax' => '0.00', 'total' => '500.00', 'currency' => 'BDT',
        ]);
        $this->receive($invoice, '100.00');

        $this->travelTo(Carbon::parse('2026-12-19 18:00:00', 'UTC'));
        $this->receive($invoice, '50.00');
        $this->receive($invoice, '20.00', 'bkash');
        $this->post(route('expenses.post'), $this->expense($branch, ['amount' => '5.55', 'expense_date' => '2026-12-19']))->assertSessionHasNoErrors();
        $this->post(route('expenses.post'), $this->expense($branch, ['amount' => '12.50']))->assertSessionHasNoErrors();
        $this->post(route('expenses.post'), $this->expense($branch, ['amount' => '7.50', 'method' => 'bank']))->assertSessionHasNoErrors();

        $this->get(route('cashbook.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('date', '2026-12-20')
            ->where('totals.opening', '94.45')->where('totals.received', '50.00')->where('totals.spent', '12.50')->where('totals.closing', '131.95')
            ->has('entries.data', 2));
        $this->get(route('cashbook.index', ['date' => '2026-12-19']))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('totals.opening', '0.00')->where('totals.received', '100.00')->where('totals.spent', '5.55')->where('totals.closing', '94.45')
            ->has('entries.data', 2));
        $this->get(route('cashbook.index', ['date' => '2026-02-31']))->assertRedirect(route('cashbook.index'))->assertSessionHasErrors('date');
        $this->withSession(['workspace_branch' => $this->otherBranch($tenant)])->get(route('cashbook.index'))
            ->assertInertia(fn (AssertableInertia $page) => $page->where('totals.closing', '0.00')->has('entries.data', 0));
    }

    public function test_cashbook_read_access_is_separate_from_writing_expenses(): void
    {
        $book = route('cashbook.index');
        $index = route('expenses.index');
        $this->get($book)->assertRedirect(route('login'));
        [$tenant, $branch] = $this->shop('expense-access', []);
        $this->get($book)->assertNotFound();
        $this->withSession(['workspace_branch' => $branch])->get($book)->assertForbidden();
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M13']])]);
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.expenses', $index));
        $this->post(route('expenses.post'), $this->expense($branch))->assertSessionHasNoErrors();
        $cashier = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $cashier->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($cashier, $tenant, 'cashier');
        $this->actingAs($cashier)->get($book)->assertHeader('Cache-Control', 'no-store, private')
            ->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.expenses', null)->where('totals.spent', '10.20'));
        $this->get($index)->assertForbidden();
        $this->post(route('expenses.post'), $this->expense($branch))->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.cashbook', $book)->where('shopMenu.urls.expenses', null));
        $this->withSession(['workspace_branch' => $this->otherBranch($tenant)])->get($book)->assertNotFound();

        [, $another] = $this->shop('expense-access-other');
        $this->withSession(['workspace_branch' => $another])->get($index)->assertInertia(fn (AssertableInertia $page) => $page->has('records.data', 0));
        $this->get($book)->assertInertia(fn (AssertableInertia $page) => $page->where('totals.spent', '0.00'));
    }

    public function test_failed_expense_requests_leave_no_ledger_entries_and_a_valid_retry_posts(): void
    {
        [$tenant, $branch] = $this->shop('expense-rollback');
        $this->withSession(['workspace_branch' => $branch]);
        $url = route('expenses.post');
        $expense = $this->expense($branch);
        $this->post($url, [...$expense, 'expense_date' => '9999-12-31'])->assertSessionHasErrors('expense_date')->assertSessionMissing('_old_input');
        $this->post($url, [...$expense, 'amount' => '0.00'])->assertSessionHasErrors('amount');
        $this->post($url, [...$expense, 'category' => '1100'])->assertSessionHasErrors('category');
        $this->post($url, [...$expense, 'branch_id' => $this->otherBranch($tenant)])->assertSessionHasErrors('branch_id');

        $account = DB::table('accounts')->insertGetId([
            'tenant_id' => $tenant, 'code' => '1000', 'name_bn' => 'নগদ', 'account_type' => 'asset', 'active' => false,
        ]);
        $this->post($url, $expense)->assertSessionHasErrors('expense');
        $this->assertDatabaseCount('accounts', 1);
        $this->assertDatabaseCount('expenses', 0);
        $this->assertDatabaseCount('journal_entries', 0);
        $this->assertDatabaseMissing('audit_logs', ['event_code' => 'expense.posted']);
        DB::table('accounts')->where('id', $account)->update(['active' => true]);
        $this->post($url, $expense)->assertSessionHasNoErrors()->assertRedirect(route('expenses.index'));
        $this->assertDatabaseCount('expenses', 1);
    }

    private function receive(int $invoice, string $amount, string $method = 'cash'): void
    {
        $this->post(route('invoices.receive', $invoice), [
            'amount' => $amount, 'method' => $method, 'reference' => $method === 'cash' ? null : 'CASHBOOK-FIXTURE',
            'idempotency_key' => Str::uuid()->toString(),
        ])->assertSessionHasNoErrors();
    }

    private function expense(int $branch, array $overrides = []): array
    {
        return ['branch_id' => $branch, 'idempotency_key' => Str::uuid()->toString(), 'category' => '5100',
            'description' => 'Synthetic supplies', 'expense_date' => Cashbook::today(), 'amount' => '10.20', 'method' => 'cash', ...$overrides];
    }

    /** @return array{int, int} */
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
            'branch_limit' => 2, 'staff_limit' => 2, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(3),
            'terms_snapshot' => json_encode(['modules' => $modules]), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return [$tenant, $branch];
    }

    private function otherBranch(int $tenant): int
    {
        return DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
    }
}
