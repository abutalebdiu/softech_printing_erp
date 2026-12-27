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
use RuntimeException;
use Tests\TestCase;

/** Voiding a wrong invoice and cancelling a wrong expense: nothing is edited or deleted, and every figure follows. */
class ReversalTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        // Midday in Dhaka, so that "today" does not change in the middle of a test.
        $this->travelTo(Carbon::parse('2026-12-27 06:00:00', 'UTC'));
    }

    public function test_voiding_an_invoice_reverses_the_sale_and_frees_the_job_to_be_billed_again(): void
    {
        [, $tenant, $branch] = $this->shop('void-basic');
        $job = $this->createJob($tenant, $branch);
        $invoice = $this->issueInvoice($job);
        $show = route('invoices.show', $invoice);
        $form = route('invoices.void.form', $invoice);
        $void = route('invoices.void.post', $invoice);

        $this->get($show)->assertInertia(fn (AssertableInertia $page) => $page->where('voidUrl', $form)->where('voided', null));
        $this->get(route('jobs.show', $job))->assertInertia(fn (AssertableInertia $page) => $page->where('billedOpen', true)->where('editUrl', null)->where('allowed', ['processing']));
        $this->get($form)->assertInertia(fn (AssertableInertia $page) => $page->component('InvoiceVoid')
            ->where('total', '57.09')->where('received', '0.00')->where('forJob', true)->where('postUrl', $void));

        $this->post($void)->assertSessionHasErrors('reason')->assertRedirect($form);
        $this->post($void, ['reason' => str_repeat('a', 256)])->assertSessionHasErrors('reason')->assertSessionMissing('_old_input');
        $this->assertDatabaseHas('invoices', ['id' => $invoice, 'state' => 'posted']);

        $this->post($void, ['reason' => 'Wrong price'])->assertSessionHasNoErrors()->assertRedirect($show);
        $this->post($void, ['reason' => 'Sent twice'])->assertSessionHasNoErrors()->assertRedirect($show);
        $this->assertDatabaseHas('invoices', ['id' => $invoice, 'state' => 'void', 'void_reason' => 'Wrong price', 'job_slot' => null, 'total' => '57.09']);
        $this->assertDatabaseCount('invoice_items', 1);
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'invoice.voided')->count());

        // The sale is taken back by a second entry that points at the first one; neither is edited.
        $sale = DB::table('journal_entries')->where('source_type', 'invoice')->first();
        $reversal = DB::table('journal_entries')->where('source_type', 'invoice_void')->first();
        $this->assertSame((int) $sale->id, (int) $reversal->reversal_of_id);
        $receivable = DB::table('accounts')->where('tenant_id', $tenant)->where('code', '1100')->value('id');
        $revenue = DB::table('accounts')->where('tenant_id', $tenant)->where('code', '4000')->value('id');
        $this->assertDatabaseHas('journal_lines', ['journal_entry_id' => $reversal->id, 'account_id' => $receivable, 'debit' => '0.00', 'credit' => '57.09']);
        $this->assertDatabaseHas('journal_lines', ['journal_entry_id' => $reversal->id, 'account_id' => $revenue, 'debit' => '57.09', 'credit' => '0.00']);

        $this->get($show)->assertInertia(fn (AssertableInertia $page) => $page->where('voided.reason', 'Wrong price')->where('voidUrl', null)
            ->where('letterhead', null)->where('payment.due', '0.00')->where('payment.postUrl', null));
        $this->get($form)->assertRedirect($show);
        $this->post(route('invoices.receive', $invoice), $this->payment('1.00'))->assertSessionHasErrors('payment');
        $this->assertDatabaseCount('payments', 0);
        $this->get(route('invoices.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('records.data.0.void', true)->where('records.data.0.due', null));
        $this->get(route('invoices.index', ['due' => '1']))->assertInertia(fn (AssertableInertia $page) => $page->has('records.data', 0));
        $this->get(route('invoices.jobs'))->assertInertia(fn (AssertableInertia $page) => $page->where('records.data.0.id', $job));
        $this->get(route('jobs.show', $job))->assertInertia(fn (AssertableInertia $page) => $page->where('billedOpen', false)
            ->where('allowed', ['processing', 'cancelled'])->where('job.payment.state', 'unbilled'));

        $again = $this->issueInvoice($job);
        $this->assertNotSame($invoice, $again);
        $this->assertDatabaseHas('invoices', ['id' => $again, 'invoice_no' => 'INV-00000002', 'state' => 'posted', 'job_slot' => 1]);
        $this->get(route('invoices.preview', $job))->assertRedirect(route('invoices.show', $again));
    }

    public function test_money_received_has_to_be_given_back_before_a_void(): void
    {
        [, $tenant, $branch] = $this->shop('void-paid');
        $invoice = $this->issueInvoice($this->createJob($tenant, $branch));
        $void = route('invoices.void.post', $invoice);
        $form = route('invoices.void.form', $invoice);
        $this->post(route('invoices.receive', $invoice), $this->payment('20.00'))->assertSessionHasNoErrors();

        $this->get($form)->assertInertia(fn (AssertableInertia $page) => $page->where('received', '20.00'));
        $this->post($void, ['reason' => 'Wrong price'])->assertSessionHasErrors('reason')->assertRedirect($form);
        $this->assertDatabaseHas('invoices', ['id' => $invoice, 'state' => 'posted']);
        $this->assertDatabaseMissing('journal_entries', ['source_type' => 'invoice_void']);

        $receipt = DB::table('payments')->value('id');
        $this->post(route('invoices.refund.post', [$invoice, $receipt]), ['amount' => '20.00', 'idempotency_key' => Str::uuid()->toString()])
            ->assertSessionHasNoErrors();
        $this->post($void, ['reason' => 'Wrong price'])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('invoices', ['id' => $invoice, 'state' => 'void']);
        // The receipt and its refund stay on the voided invoice.
        $this->get(route('invoices.show', $invoice))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('payment.history.data', 2)->where('payment.received', '0.00')->where('payment.history.data.1.refundUrl', null));
    }

    public function test_only_people_who_may_refund_can_void_or_cancel_an_expense(): void
    {
        [$owner, $tenant, $branch] = $this->shop('reversal-roles');
        $invoice = $this->issueInvoice($this->createJob($tenant, $branch));
        $this->post(route('expenses.post'), $this->expense($branch))->assertSessionHasNoErrors();
        $expense = DB::table('expenses')->value('id');

        $this->actingAs($this->member($tenant, $branch, 'cashier'))->withSession(['workspace_branch' => $branch]);
        $this->get(route('invoices.show', $invoice))->assertInertia(fn (AssertableInertia $page) => $page->where('voidUrl', null));
        $this->get(route('invoices.void.form', $invoice))->assertForbidden();
        $this->post(route('invoices.void.post', $invoice), ['reason' => 'No'])->assertForbidden();
        $this->get(route('expenses.reverse.form', $expense))->assertForbidden();
        $this->post(route('expenses.reverse.post', $expense), ['reason' => 'No'])->assertForbidden();
        $this->assertDatabaseMissing('invoices', ['state' => 'void']);
        $this->assertDatabaseMissing('expenses', ['state' => 'reversed']);

        // Another branch and another shop cannot reach either record.
        $other = DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->actingAs($owner)->withSession(['workspace_branch' => $other]);
        $this->post(route('invoices.void.post', $invoice), ['reason' => 'No'])->assertNotFound();
        $this->post(route('expenses.reverse.post', $expense), ['reason' => 'No'])->assertNotFound();
        [, , $elsewhere] = $this->shop('reversal-roles-other');
        $this->withSession(['workspace_branch' => $elsewhere]);
        $this->get(route('invoices.void.form', $invoice))->assertNotFound();
        $this->post(route('invoices.void.post', $invoice), ['reason' => 'No'])->assertNotFound();
        $this->get(route('expenses.reverse.form', $expense))->assertNotFound();
        $this->post(route('expenses.reverse.post', $expense), ['reason' => 'No'])->assertNotFound();

        $this->actingAs($this->member($tenant, $branch, 'accountant'))->withSession(['workspace_branch' => $branch]);
        $this->post(route('invoices.void.post', $invoice), ['reason' => 'Yes'])->assertSessionHasNoErrors();
        $this->post(route('expenses.reverse.post', $expense), ['reason' => 'Yes'])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('invoices', ['id' => $invoice, 'state' => 'void']);
        $this->assertDatabaseHas('expenses', ['id' => $expense, 'state' => 'reversed']);
    }

    public function test_a_void_is_counted_on_the_day_it_is_made_and_earlier_days_stay_as_they_were(): void
    {
        [, $tenant, $branch] = $this->shop('void-report');
        $this->travelTo(Carbon::parse('2026-12-26 06:00:00', 'UTC'));
        $wrong = $this->issueInvoice($this->createJob($tenant, $branch));
        $this->travelTo(Carbon::parse('2026-12-27 06:00:00', 'UTC'));
        $this->issueInvoice($this->createJob($tenant, $branch));
        $today = $this->issueInvoice($this->createJob($tenant, $branch));
        $report = fn (string $from, string $to) => route('reports.sales', ['from' => $from, 'to' => $to]);
        $this->withSession(['workspace_branch' => $branch]);

        $this->post(route('invoices.void.post', $wrong), ['reason' => 'Wrong price'])->assertSessionHasNoErrors();
        $this->post(route('invoices.void.post', $today), ['reason' => 'Twice'])->assertSessionHasNoErrors();

        $this->get($report('2026-12-26', '2026-12-26'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('totals.invoices', 1)->where('totals.sales', '57.09')->where('totals.voidedBills', 0)->where('totals.stillDue', '0.00'));
        // Two bills of 57.09 were issued today, and two of 57.09 voided today: one of them from yesterday.
        $this->get($report('2026-12-27', '2026-12-27'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('totals.invoices', 2)->where('totals.sales', '0.00')->where('totals.voided', '114.18')->where('totals.voidedBills', 2)
            ->where('totals.stillDue', '57.09')->where('days.0.sales', '0.00')->where('days.0.voided', '114.18'));
        $this->get($report('2026-12-26', '2026-12-27'))->assertInertia(fn (AssertableInertia $page) => $page->where('totals.sales', '57.09'));
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('today.salesToday', '0.00')->where('today.due', '57.09'));
        $this->get(route('reports.dues'))->assertInertia(fn (AssertableInertia $page) => $page->where('total', '57.09')->where('invoices', 1));
    }

    public function test_a_free_invoice_is_voided_without_a_journal_entry(): void
    {
        [, $tenant, $branch] = $this->shop('void-free');
        $invoice = $this->issueInvoice($this->createJob($tenant, $branch, '0.00'));

        $this->post(route('invoices.void.post', $invoice), ['reason' => 'Wrong job'])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('invoices', ['id' => $invoice, 'state' => 'void']);
        $this->assertDatabaseCount('journal_entries', 0);
    }

    public function test_cancelling_a_cash_expense_puts_the_money_back_in_todays_cashbook(): void
    {
        [, $tenant, $branch] = $this->shop('expense-reversal');
        $this->withSession(['workspace_branch' => $branch]);
        $this->post(route('expenses.post'), $this->expense($branch))->assertSessionHasNoErrors();
        $expense = (int) DB::table('expenses')->value('id');
        $form = route('expenses.reverse.form', $expense);
        $post = route('expenses.reverse.post', $expense);

        $this->get(route('expenses.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('records.data.0.reverseUrl', $form)->where('records.data.0.reversalReason', null));
        $this->get($form)->assertInertia(fn (AssertableInertia $page) => $page->component('ShopExpenseReverse')
            ->where('amount', '10.20')->where('method', 'cash')->where('postUrl', $post));
        $this->post($post)->assertSessionHasErrors('reason')->assertRedirect($form);

        $this->post($post, ['reason' => 'Entered twice'])->assertSessionHasNoErrors()->assertRedirect(route('expenses.index'));
        $this->post($post, ['reason' => 'Again'])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('expenses', ['id' => $expense, 'state' => 'reversed', 'reversal_reason' => 'Entered twice', 'amount' => '10.20']);
        $this->assertDatabaseCount('journal_entries', 2);
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'expense.reversed')->count());
        $this->get($form)->assertRedirect(route('expenses.index'));
        $this->get(route('expenses.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('records.data.0.reverseUrl', null)->where('records.data.0.reversalReason', 'Entered twice'));

        $number = 'EXP-'.str_pad((string) $expense, 8, '0', STR_PAD_LEFT);
        $this->get(route('cashbook.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('totals.received', '10.20')->where('totals.spent', '10.20')->where('totals.closing', '0.00')
            ->where('entries.data.0.type', 'expense_reversal')->where('entries.data.0.direction', 'in')->where('entries.data.0.number', $number)
            ->where('entries.data.0.description', 'Synthetic supplies')->where('entries.data.1.type', 'expense'));
        $this->get(route('reports.income-expense'))->assertInertia(fn (AssertableInertia $page) => $page->where('totals.expense', '0.00'));
    }

    public function test_a_cash_expense_is_not_cancelled_into_a_finished_day_and_a_bank_one_needs_no_drawer(): void
    {
        [, $tenant, $branch] = $this->shop('expense-locked-day');
        $this->withSession(['workspace_branch' => $branch]);
        $this->post(route('expenses.post'), $this->expense($branch))->assertSessionHasNoErrors();
        $this->post(route('expenses.post'), $this->expense($branch, ['method' => 'bank', 'amount' => '5.00']))->assertSessionHasNoErrors();
        [$cash, $bank] = DB::table('expenses')->orderBy('id')->pluck('id')->all();
        $this->post(route('cash-shifts.open'), ['branch_id' => $branch, 'date' => Cashbook::today(), 'amount' => '100.00',
            'idempotency_key' => Str::uuid()->toString()])->assertSessionHasNoErrors();
        $shift = DB::table('cash_shifts')->value('id');
        // The expense was entered before the shift was opened, so the drawer still holds what it started with.
        $this->post(route('cash-shifts.close', $shift), ['amount' => '100.00', 'expected' => '100.00'])->assertSessionHasNoErrors();
        $this->post(route('cash-shifts.finalize', $shift))->assertSessionHasNoErrors();

        $this->post(route('expenses.reverse.post', $cash), ['reason' => 'Too late today'])->assertSessionHasErrors('reason');
        $this->assertDatabaseHas('expenses', ['id' => $cash, 'state' => 'posted']);
        $this->post(route('expenses.reverse.post', $bank), ['reason' => 'Wrong amount'])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('expenses', ['id' => $bank, 'state' => 'reversed']);
    }

    public function test_the_migrations_will_not_go_back_over_voided_invoices_or_cancelled_expenses(): void
    {
        [, $tenant, $branch] = $this->shop('reversal-rollback');
        $invoice = $this->issueInvoice($this->createJob($tenant, $branch));
        $this->post(route('expenses.post'), $this->expense($branch))->assertSessionHasNoErrors();
        $this->post(route('expenses.reverse.post', DB::table('expenses')->value('id')), ['reason' => 'Wrong'])->assertSessionHasNoErrors();
        $this->post(route('invoices.void.post', $invoice), ['reason' => 'Wrong'])->assertSessionHasNoErrors();

        // A database error is a RuntimeException too, so only the message proves that the guard stopped it.
        foreach ([
            '2026_12_27_081843_add_reversal_fields_to_expenses' => 'Reversed expenses exist.',
            '2026_12_27_081844_add_void_fields_to_invoices' => 'Voided invoices exist.',
        ] as $migration => $message) {
            try {
                (require database_path('migrations/'.$migration.'.php'))->down();
                $this->fail($migration.' rolled back over reversed records.');
            } catch (RuntimeException $refused) {
                $this->assertStringStartsWith($message, $refused->getMessage());
            }
        }
    }

    /** @return array{User, int, int} */
    private function shop(string $slug): array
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
            'branch_limit' => 2, 'staff_limit' => 5, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDays(5), 'ends_at' => now()->addDays(3),
            'terms_snapshot' => json_encode(['modules' => ['M12', 'M13']]), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return [$owner, $tenant, $branch];
    }

    private function member(int $tenant, int $branch, string $role): User
    {
        $user = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $user->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);

        return $user;
    }

    private function createJob(int $tenant, int $branch, string $price = '45.67'): int
    {
        $service = DB::table('services')->where('tenant_id', $tenant)->where('base_price', $price)->value('id');
        if ($service === null) {
            $category = DB::table('service_categories')->insertGetId([
                'tenant_id' => $tenant, 'code' => 'PRINT', 'name_bn' => 'প্রিন্ট', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
            ]);
            $service = DB::table('services')->insertGetId([
                'tenant_id' => $tenant, 'category_id' => $category, 'code' => 'COPY', 'name_bn' => 'প্রিন্ট কপি', 'name_en' => 'Printing',
                'unit' => 'hour', 'base_price' => $price, 'active' => true, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        $this->withSession(['workspace_branch' => $branch])->post(route('jobs.store'), [
            'branch_id' => $branch, 'submission' => Str::uuid()->toString(), 'priority' => 'normal',
            'items' => [['service_id' => $service, 'quantity' => '1.25', 'quoted_price' => $price]],
        ])->assertSessionHasNoErrors()->assertRedirect();

        return DB::table('service_jobs')->where('tenant_id', $tenant)->max('id');
    }

    private function issueInvoice(int $job): int
    {
        $this->post(route('invoices.post', $job))->assertSessionHasNoErrors()->assertRedirect();

        return DB::table('invoices')->where('service_job_id', $job)->where('state', 'posted')->value('id');
    }

    /** @return array{amount: string, method: string, reference: ?string, idempotency_key: string} */
    private function payment(string $amount): array
    {
        return ['amount' => $amount, 'method' => 'cash', 'reference' => null, 'idempotency_key' => Str::uuid()->toString()];
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function expense(int $branch, array $overrides = []): array
    {
        return ['branch_id' => $branch, 'idempotency_key' => Str::uuid()->toString(), 'category' => '5100',
            'description' => 'Synthetic supplies', 'expense_date' => Cashbook::today(), 'amount' => '10.20', 'method' => 'cash', ...$overrides];
    }
}
