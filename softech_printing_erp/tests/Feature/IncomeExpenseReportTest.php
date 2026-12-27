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

class IncomeExpenseReportTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->travelTo(Carbon::parse('2026-12-18 17:59:59', 'UTC'));
    }

    public function test_report_counts_posted_service_income_and_expenses_on_their_dhaka_dates(): void
    {
        [, $tenant, $branch] = $this->shop('income-expense-dates');
        $service = $this->service($tenant, '40.10');
        $this->sale($branch, $service, '40.10');

        $this->travelTo(Carbon::parse('2026-12-18 18:00:00', 'UTC'));
        $invoice = $this->sale($branch, $service, '40.10');
        $this->post(route('invoices.receive', $invoice), [
            'amount' => '15.00', 'method' => 'cash', 'idempotency_key' => Str::uuid()->toString(),
        ])->assertSessionHasNoErrors();
        $receipt = DB::table('payments')->value('id');
        $this->post(route('invoices.refund.post', [$invoice, $receipt]), [
            'amount' => '3.00', 'idempotency_key' => Str::uuid()->toString(),
        ])->assertSessionHasNoErrors();

        $this->travelTo(Carbon::parse('2026-12-19 17:59:59', 'UTC'));
        $this->sale($branch, $service, '40.10');
        $this->expense($branch, '2026-12-18', '70.00', '5100');
        $this->expense($branch, '2026-12-19', '15.01', '5100');
        $this->expense($branch, '2026-12-19', '10.02', '5200', 'cash');

        $this->travelTo(Carbon::parse('2026-12-19 18:00:00', 'UTC'));
        $this->sale($branch, $service, '40.10');
        $this->expense($branch, '2026-12-20', '150.00', '5100');

        $this->get(route('reports.income-expense', ['from' => '2026-12-19', 'to' => '2026-12-19']))
            ->assertInertia(fn (AssertableInertia $page) => $page->component('IncomeExpenseReport')
                ->where('from', '2026-12-19')->where('to', '2026-12-19')->where('today', '2026-12-20')
                ->where('totals', ['income' => '80.20', 'expense' => '25.03', 'net' => '55.17'])
                ->has('accounts.income', 1)->where('accounts.income.0.amount', '80.20')
                ->has('accounts.expense', 2)->where('accounts.expense.0.amount', '15.01')->where('accounts.expense.1.amount', '10.02'));
        $this->get(route('reports.income-expense'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('from', '2026-12-01')->where('to', '2026-12-20')
            ->where('totals', ['income' => '160.40', 'expense' => '245.03', 'net' => '-84.63']));
    }

    public function test_report_uses_both_sides_of_active_and_archived_accounts_with_exact_decimal_totals(): void
    {
        [, $tenant, $branch] = $this->shop('income-expense-precision');
        $this->expense($branch, '2026-12-18', '9000000000000000.09', '5100');
        $this->expense($branch, '2026-12-18', '9000000000000000.08', '5100');
        $this->expense($branch, '2026-12-18', '0.01', '5100');
        $original = DB::table('journal_entries')->where('source_type', 'expense')->max('id');
        $reversal = DB::table('journal_entries')->insertGetId([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'entry_no' => 'JE-FIXTURE-REVERSAL', 'source_type' => 'expense_reversal',
            'source_ref' => (string) $original, 'posted_at' => now(), 'reversal_of_id' => $original, 'idempotency_key' => 'fixture-expense-reversal',
        ]);
        foreach (DB::table('journal_lines')->where('journal_entry_id', $original)->get() as $line) {
            DB::table('journal_lines')->insert([
                'tenant_id' => $tenant, 'journal_entry_id' => $reversal, 'account_id' => $line->account_id,
                'debit' => $line->credit, 'credit' => $line->debit,
            ]);
        }
        DB::table('accounts')->where('tenant_id', $tenant)->where('code', '5100')->update(['active' => false]);

        $this->get(route('reports.income-expense'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('totals', ['income' => '0.00', 'expense' => '18000000000000000.17', 'net' => '-18000000000000000.17'])
            ->has('accounts.income', 0)->has('accounts.expense', 1)->where('accounts.expense.0.code', '5100')
            ->where('accounts.expense.0.amount', '18000000000000000.17'));
    }

    public function test_report_limits_data_to_the_selected_branch_and_requires_accounting_access(): void
    {
        $url = route('reports.income-expense');
        $this->get($url)->assertRedirect(route('login'));
        [$owner, $tenant, $branch] = $this->shop('income-expense-scope');
        $this->sale($branch, $this->service($tenant, '22.00'), '22.00');
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.incomeExpense', $url));
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page->where('totals.income', '22.00'));
        $this->get(route('reports.income-expense', ['from' => '2026-12-18', 'to' => '2026-12-17']))
            ->assertRedirect($url)->assertSessionHasErrors(['to' => __('income_expense.date_order')]);
        $this->get(route('reports.income-expense', ['from' => 'invalid', 'to' => '2026-12-19']))
            ->assertRedirect($url)->assertSessionHasErrors(['from', 'to']);
        $otherBranch = DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $empty = fn (AssertableInertia $page) => $page->where('totals', ['income' => '0.00', 'expense' => '0.00', 'net' => '0.00'])
            ->has('accounts.income', 0)->has('accounts.expense', 0);
        $this->withSession(['workspace_branch' => $otherBranch])->get($url)->assertInertia($empty);
        $this->shop('income-expense-other-shop');
        $this->get($url)->assertInertia($empty);

        $cashier = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $cashier->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($cashier, $tenant, 'cashier');
        $this->actingAs($cashier)->withSession(['workspace_branch' => $branch])->get($url)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.incomeExpense', null));
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => []])]);
        $this->actingAs($owner)->get($url)->assertForbidden();
    }

    public function test_received_goods_are_shown_beside_the_report_but_never_counted_in_it(): void
    {
        [, $tenant, $branch] = $this->shop('income-expense-purchases');
        $this->get(route('reports.income-expense'))->assertInertia(fn (AssertableInertia $page) => $page->where('purchases', '0.00'));
        $supplier = DB::table('suppliers')->insertGetId([
            'tenant_id' => $tenant, 'name' => 'Synthetic supplier', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $purchase = fn (string $number, string $at, string $total, int $in) => DB::table('purchases')->insert([
            'tenant_id' => $tenant, 'branch_id' => $in, 'supplier_id' => $supplier, 'purchase_no' => $number,
            'supplier_name_snapshot' => 'Synthetic supplier', 'state' => 'received', 'purchased_at' => $at,
            'receiving_key' => Str::uuid()->toString(), 'total' => $total,
        ]);
        $other = DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        // 00:00 on 1 December and 23:59:59 on 18 December in Dhaka count; the moment before and another branch do not.
        $purchase('PUR-00000001', '2026-11-30 18:00:00', '4500.10', $branch);
        $purchase('PUR-00000002', '2026-12-18 17:59:59', '0.20', $branch);
        $purchase('PUR-00000003', '2026-11-30 17:59:59', '99.00', $branch);
        $purchase('PUR-00000004', '2026-12-10 06:00:00', '77.00', $other);

        $this->get(route('reports.income-expense'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('purchases', '4500.30')->where('totals', ['income' => '0.00', 'expense' => '0.00', 'net' => '0.00']));
    }

    /** @return array{User, int, int} */
    private function shop(string $slug): array
    {
        $owner = User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertSessionHasNoErrors();
        $tenant = DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = DB::table('branches')->where('tenant_id', $tenant)->value('id');
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00', 'term_days' => 30, 'branch_limit' => 2,
            'staff_limit' => 3, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(3),
            'terms_snapshot' => json_encode(['modules' => ['M13']]), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $branch]);

        return [$owner, $tenant, $branch];
    }

    private function service(int $tenant, string $price): int
    {
        $category = DB::table('service_categories')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'PRINT', 'name_bn' => 'প্রিন্ট', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);

        return DB::table('services')->insertGetId([
            'tenant_id' => $tenant, 'category_id' => $category, 'code' => 'COPY', 'name_bn' => 'কপি',
            'unit' => 'page', 'base_price' => $price, 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function sale(int $branch, int $service, string $price): int
    {
        $key = Str::uuid()->toString();
        $this->post(route('invoices.counter.post'), [
            'branch_id' => $branch, 'submission' => $key,
            'items' => [['service_id' => $service, 'quantity' => '1', 'quoted_price' => $price, 'quoted_unit' => 'page']],
        ])->assertSessionHasNoErrors();

        return DB::table('invoices')->where('counter_key', $key)->value('id');
    }

    private function expense(int $branch, string $date, string $amount, string $category, string $method = 'bank'): void
    {
        $this->post(route('expenses.post'), [
            'branch_id' => $branch, 'expense_date' => $date, 'category' => $category, 'amount' => $amount,
            'description' => 'Supplies and operating costs', 'method' => $method, 'idempotency_key' => Str::uuid()->toString(),
        ])->assertSessionHasNoErrors();
    }
}
