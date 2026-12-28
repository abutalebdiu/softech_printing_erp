<?php

namespace Tests\Feature;

use App\InvoicePayments;
use App\Models\User;
use App\TenantRoles;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use RuntimeException;
use Tests\TestCase;

class SalesInvoiceTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_post_uses_job_snapshots_and_records_one_balanced_entry_on_replay(): void
    {
        [, $tenant, $branch] = $this->shop('invoice-snapshot');
        $job = $this->createJob($tenant, $branch);
        $preview = route('invoices.preview', $job);
        $post = route('invoices.post', $job);

        DB::table('services')->where('tenant_id', $tenant)->update(['name_en' => 'New name', 'base_price' => '99.00']);
        $this->get(route('jobs.show', $job))->assertInertia(fn (AssertableInertia $page) => $page->where('invoice.url', $preview));
        $this->get(route('invoices.jobs'))->assertInertia(fn (AssertableInertia $page) => $page->where('records.data.0.url', $preview));
        $this->get($preview)->assertInertia(fn (AssertableInertia $page) => $page->component('SalesInvoiceDetails')
            ->where('number', null)->where('total', '57.09')->where('items.0.name_en', 'Printing'));

        $this->post($post, ['total' => '0.01', 'tenant_id' => $tenant + 1])->assertSessionHasNoErrors()->assertRedirect();
        $invoice = DB::table('invoices')->first();
        $url = route('invoices.show', $invoice->id);
        $this->post($post)->assertRedirect($url);
        $this->get($preview)->assertRedirect($url);
        $this->get($url)->assertHeader('Cache-Control', 'no-store, private')->assertInertia(fn (AssertableInertia $page) => $page
            ->where('number', 'INV-00000001')->where('total', '57.09')->where('postUrl', null)->where('items.0.price', '45.67'));
        $this->get(route('invoices.jobs'))->assertInertia(fn (AssertableInertia $page) => $page->has('records.data', 0));
        $this->get(route('invoices.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('records.data.0.url', $url));
        $this->assertDatabaseHas('invoices', ['service_job_id' => $job, 'customer_id' => null, 'total' => '57.09', 'state' => 'posted', 'currency' => 'BDT']);
        $this->assertDatabaseCount('invoices', 1);
        $this->assertDatabaseCount('invoice_items', 1);
        $this->assertDatabaseCount('accounts', 2);
        $this->assertDatabaseCount('journal_entries', 1);
        $this->assertDatabaseCount('journal_lines', 2);
        $receivable = DB::table('accounts')->where('tenant_id', $tenant)->where('code', '1100')->value('id');
        $revenue = DB::table('accounts')->where('tenant_id', $tenant)->where('code', '4000')->value('id');
        $entry = DB::table('journal_entries')->where('tenant_id', $tenant)->where('source_type', 'invoice')->where('source_ref', (string) $invoice->id)->value('id');
        $this->assertDatabaseHas('journal_lines', ['journal_entry_id' => $entry, 'account_id' => $receivable, 'debit' => '57.09', 'credit' => '0.00']);
        $this->assertDatabaseHas('journal_lines', ['journal_entry_id' => $entry, 'account_id' => $revenue, 'debit' => '0.00', 'credit' => '57.09']);
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'invoice.posted')->count());

        $this->get(route('jobs.show', $job))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('invoice.url', $url)->where('allowed', ['processing']));
        $this->post(route('jobs.status', $job), ['status' => 'cancelled', 'version' => 1])->assertSessionHasErrors('status');
        $this->post(route('jobs.status', $job), ['status' => 'processing', 'version' => 1])->assertSessionHasNoErrors();
    }

    public function test_sales_access_checks_entitlement_membership_role_and_selected_branch(): void
    {
        $index = route('invoices.index');
        $this->get($index)->assertRedirect(route('login'));
        [$owner, $tenant, $branch] = $this->shop('invoice-access', ['M12']);
        $this->get($index)->assertNotFound();
        $job = $this->createJob($tenant, $branch);
        $this->get($index)->assertForbidden();
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M13']])]);
        $worker = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $worker->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->actingAs($worker)->get($index)->assertForbidden();
        $this->post(route('invoices.post', $job))->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.invoices', null));
        TenantRoles::assign($worker, $tenant, 'cashier');
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.invoices', $index));
        $this->get(route('jobs.show', $job))->assertForbidden();
        $this->post(route('invoices.post', $job))->assertSessionHasNoErrors()->assertRedirect();

        $invoice = DB::table('invoices')->value('id');
        $receive = route('invoices.receive', $invoice);
        $this->post($receive, $this->payment('1.00'))->assertSessionHasNoErrors()->assertRedirect(route('invoices.show', $invoice));
        TenantRoles::assign($worker, $tenant, null);
        $this->post($receive, $this->payment('1.00'))->assertForbidden();
        $other = $this->branch($tenant);
        $this->actingAs($owner)->withSession(['workspace_branch' => $other]);
        $this->get($index)->assertInertia(fn (AssertableInertia $page) => $page->has('records.data', 0));
        $this->get(route('invoices.show', $invoice))->assertNotFound();
        $this->get(route('invoices.preview', $job))->assertNotFound();
        $this->post(route('invoices.post', $job))->assertNotFound();
        $this->post($receive, $this->payment('1.00'))->assertNotFound();
        [, , $otherTenantBranch] = $this->shop('invoice-other');
        $this->withSession(['workspace_branch' => $otherTenantBranch])->get(route('invoices.show', $invoice))->assertNotFound();
        $this->post(route('invoices.post', $job))->assertNotFound();
        $this->post($receive, $this->payment('1.00'))->assertNotFound();
    }

    public function test_an_operator_bills_and_takes_money_but_leaves_refunds_voids_and_accounts_alone(): void
    {
        [, $tenant, $branch] = $this->shop('invoice-operator');
        $job = $this->createJob($tenant, $branch);
        $operator = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $operator->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($operator, $tenant, 'operator');
        $this->actingAs($operator)->withSession(['workspace_branch' => $branch]);

        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shopMenu.urls.counter', route('invoices.counter'))->where('shopMenu.urls.invoices', route('invoices.index'))
            ->where('shopMenu.urls.cashbook', null)->where('shopMenu.urls.cashShifts', null)->where('shopMenu.urls.expenses', null)
            ->where('shopMenu.urls.salesReport', null)->where('shopMenu.urls.duesReport', null));
        $this->get(route('jobs.show', $job))->assertInertia(fn (AssertableInertia $page) => $page->where('invoice.url', route('invoices.preview', $job)));
        $this->get(route('invoices.counter'))->assertOk();
        $this->get(route('invoices.jobs'))->assertOk();
        $this->get(route('invoices.preview', $job))->assertOk();

        $service = DB::table('services')->where('tenant_id', $tenant)->first();
        $this->post(route('invoices.counter.post'), ['branch_id' => $branch, 'submission' => Str::uuid()->toString(), 'items' => [
            ['service_id' => $service->id, 'quantity' => '2', 'quoted_price' => (string) $service->base_price, 'quoted_unit' => $service->unit],
        ]])->assertSessionHasNoErrors()->assertRedirect();
        $invoice = (int) DB::table('invoices')->value('id');
        $this->post(route('invoices.receive', $invoice), $this->payment('1.00'))->assertSessionHasNoErrors()->assertRedirect(route('invoices.show', $invoice));
        $receipt = (int) DB::table('payments')->value('id');
        $this->assertDatabaseHas('payments', ['id' => $receipt, 'invoice_id' => $invoice, 'direction' => 'receipt']);
        $this->get(route('invoices.show', $invoice))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('voidUrl', null)->where('payment.history.data.0.refundUrl', null));
        $this->get(route('invoices.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('exportUrl', null)->where('excelUrl', null));
        $this->post(route('invoices.post', $job))->assertSessionHasNoErrors()->assertRedirect();

        foreach ([route('invoices.void.form', $invoice), route('invoices.refund.form', [$invoice, $receipt]), route('expenses.index'),
            route('cashbook.index'), route('cash-shifts.index'), route('bank-reconciliation.index'), route('inventory.stock'),
            route('reports.sales'), route('reports.dues'), route('reports.income-expense'), route('exports.invoices')] as $url) {
            $this->get($url)->assertForbidden();
        }
        $this->post(route('invoices.void.post', $invoice), ['reason' => 'Synthetic reason'])->assertForbidden();
        $this->post(route('invoices.refund.post', [$invoice, $receipt]), $this->payment('1.00'))->assertForbidden();
        $this->assertDatabaseCount('payments', 1);
        $this->assertDatabaseMissing('invoices', ['state' => 'void']);
    }

    public function test_failed_ledger_post_rolls_back_the_invoice_and_can_be_retried(): void
    {
        [, $tenant, $branch] = $this->shop('invoice-rollback');
        $job = $this->createJob($tenant, $branch);
        DB::table('accounts')->insert([
            'tenant_id' => $tenant, 'code' => '4000', 'name_bn' => 'বিক্রি', 'account_type' => 'income', 'active' => false,
        ]);

        $this->post(route('invoices.post', $job))->assertSessionHasErrors('invoice');
        $this->assertDatabaseCount('invoices', 0);
        $this->assertDatabaseCount('invoice_items', 0);
        $this->assertDatabaseCount('journal_entries', 0);
        $this->assertDatabaseCount('journal_lines', 0);
        $this->assertDatabaseCount('accounts', 1);
        $this->assertDatabaseMissing('audit_logs', ['event_code' => 'invoice.posted']);

        DB::table('accounts')->where('tenant_id', $tenant)->where('code', '4000')->update(['active' => true]);
        $this->post(route('invoices.post', $job))->assertSessionHasNoErrors()->assertRedirect();
        $this->assertDatabaseHas('invoices', ['invoice_no' => 'INV-00000001']);
        $this->assertDatabaseCount('journal_entries', 1);
    }

    public function test_cancelled_jobs_are_rejected_and_free_jobs_create_no_financial_entry(): void
    {
        [, $tenant, $branch] = $this->shop('invoice-free');
        $job = $this->createJob($tenant, $branch, '0.00');
        $this->post(route('invoices.post', $job))->assertSessionHasNoErrors()->assertRedirect();
        $this->assertDatabaseHas('invoices', ['service_job_id' => $job, 'total' => '0.00']);
        $this->assertDatabaseCount('journal_entries', 0);

        $cancelled = $this->createJob($tenant, $branch, '0.00');
        $this->post(route('jobs.status', $cancelled), ['status' => 'cancelled', 'version' => 1, 'note' => 'Synthetic reason'])->assertSessionHasNoErrors();
        $this->post(route('invoices.post', $cancelled))->assertSessionHasErrors('invoice');
        $this->assertDatabaseCount('invoices', 1);
    }

    public function test_invoice_job_identity_is_enforced_by_the_database(): void
    {
        [, $tenant, $branch] = $this->shop('invoice-foreign-key');
        $job = $this->createJob($tenant, $branch);
        $other = $this->branch($tenant);

        $this->expectException(QueryException::class);
        DB::table('invoices')->insert([
            'tenant_id' => $tenant, 'branch_id' => $other, 'service_job_id' => $job, 'invoice_no' => 'FIXTURE',
            'state' => 'posted', 'issued_at' => now(), 'subtotal' => '10.00', 'discount' => '0.00', 'tax' => '0.00', 'total' => '10.00', 'currency' => 'BDT',
        ]);
    }

    public function test_cash_and_digital_receipts_settle_the_balance_and_post_exact_journal_entries(): void
    {
        [, $tenant, $branch] = $this->shop('payment-settlement');
        $invoice = $this->issueInvoice($tenant, $branch);
        $show = route('invoices.show', $invoice);
        $receive = route('invoices.receive', $invoice);
        $due = route('invoices.index', ['due' => '1']);
        $cash = $this->payment('২০.০৫');

        $this->post($receive, $cash)->assertSessionHasNoErrors()->assertRedirect($show);
        $this->post($receive, [...$cash, 'amount' => '20.05'])->assertSessionHasNoErrors()->assertRedirect($show);
        $this->post($receive, [...$cash, 'amount' => '20.06'])->assertSessionHasErrors('payment');
        $this->get($show)->assertInertia(fn (AssertableInertia $page) => $page->where('payment.received', '20.05')
            ->where('payment.due', '37.04')->where('payment.postUrl', $receive)->where('payment.history.data.0.method', 'cash'));
        $this->get($due)->assertInertia(fn (AssertableInertia $page) => $page->where('onlyDue', true)->where('records.data.0.due', '37.04'));
        $this->post($receive, $this->payment('37.05'))->assertSessionHasErrors('amount');

        $digital = $this->payment('37.04', 'bkash', 'bn-test/abc');
        $this->post($receive, $digital)->assertSessionHasNoErrors()->assertRedirect($show);
        $this->post($receive, $digital)->assertSessionHasNoErrors()->assertRedirect($show);
        $this->post($receive, $this->payment('0.01'))->assertSessionHasErrors('amount');
        $this->get($show)->assertInertia(fn (AssertableInertia $page) => $page->where('total', '57.09')
            ->where('payment.received', '57.09')->where('payment.due', '0.00')->where('payment.postUrl', null)
            ->where('payment.history.data.0.reference', 'BN-TEST/ABC')->has('payment.history.data', 2));
        $this->get($due)->assertInertia(fn (AssertableInertia $page) => $page->has('records.data', 0));
        $this->assertDatabaseHas('invoices', ['id' => $invoice, 'total' => '57.09', 'state' => 'posted', 'version' => 1]);
        $this->assertDatabaseCount('payments', 2);
        $this->assertDatabaseCount('journal_entries', 3);
        $this->assertDatabaseCount('journal_lines', 6);

        $entries = DB::table('journal_lines')->join('journal_entries', 'journal_entries.id', '=', 'journal_lines.journal_entry_id')
            ->join('accounts', 'accounts.id', '=', 'journal_lines.account_id')->where('journal_entries.source_type', 'payment')
            ->orderBy('journal_lines.id')->get(['accounts.code', 'journal_lines.debit', 'journal_lines.credit'])
            ->map(fn (object $line): array => [$line->code, $line->debit, $line->credit])->all();
        $this->assertSame([
            ['1000', '20.05', '0.00'], ['1100', '0.00', '20.05'], ['1010', '37.04', '0.00'], ['1100', '0.00', '37.04'],
        ], $entries);
        $events = DB::table('audit_logs')->where('event_code', 'payment.received')->pluck('changes');
        $this->assertCount(2, $events);
        $this->assertStringNotContainsString('BN-TEST/ABC', $events->implode(' '));
    }

    public function test_invalid_receipts_and_reused_digital_references_leave_no_new_payment(): void
    {
        [, $tenant, $branch] = $this->shop('payment-reference');
        $first = $this->issueInvoice($tenant, $branch);
        $receive = route('invoices.receive', $first);
        $this->post($receive, $this->payment('1.00', 'bank'))->assertSessionHasErrors('reference')->assertSessionMissing('_old_input');
        $this->post($receive, $this->payment('1.00', 'cash', 'CASH-REF'))->assertSessionHasErrors('reference');
        $this->post($receive, $this->payment('0.00'))->assertSessionHasErrors('amount');
        $firstPayment = $this->payment('1.00', 'bank', 'dup-9');
        $this->post($receive, $firstPayment)->assertSessionHasNoErrors();

        $second = $this->issueInvoice($tenant, $branch);
        $this->post(route('invoices.receive', $second), $firstPayment)->assertSessionHasErrors('payment');
        $number = DB::table('invoices')->where('id', $first)->value('invoice_no');
        $this->post(route('invoices.receive', $second), $this->payment('1.00', 'bank', 'DUP-9'))
            ->assertSessionHasErrors(['reference' => __('invoice_payments.reference_used', ['invoice' => $number], 'bn')]);
        $this->assertDatabaseCount('payments', 1);

        // Another shop has its own wallet and bank account, so the same reference is free there and tells nothing about this shop.
        [, $otherTenant, $otherBranch] = $this->shop('payment-reference-other');
        $otherInvoice = $this->issueInvoice($otherTenant, $otherBranch);
        $this->post(route('invoices.receive', $otherInvoice), $this->payment('1.00', 'bank', 'DUP-9'))->assertSessionHasNoErrors();
        $this->assertDatabaseCount('payments', 2);
        $this->assertSame(2, DB::table('journal_entries')->where('source_type', 'payment')->count());
    }

    public function test_the_shop_reference_migration_will_not_go_back_over_references_two_shops_share(): void
    {
        $migration = require database_path('migrations/2026_12_27_081056_scope_payment_references_to_the_shop.php');
        foreach (['shared-one', 'shared-two'] as $slug) {
            [, $tenant, $branch] = $this->shop($slug);
            $this->post(route('invoices.receive', $this->issueInvoice($tenant, $branch)), $this->payment('1.00', 'bkash', 'SAME-1'))->assertSessionHasNoErrors();
        }

        // A database error is a RuntimeException too, so only the message proves that the guard stopped it.
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('Two shops have recorded the same transaction reference.');
        $migration->down();
    }

    public function test_receipt_and_ledger_are_atomic_and_balances_keep_the_last_cent_on_large_amounts(): void
    {
        [, $tenant, $branch] = $this->shop('payment-exact');
        $invoice = $this->issueInvoice($tenant, $branch, '7200000000000000.08');
        $receive = route('invoices.receive', $invoice);
        $show = route('invoices.show', $invoice);
        $account = DB::table('accounts')->insertGetId([
            'tenant_id' => $tenant, 'code' => '1010', 'name_bn' => 'ডিজিটাল জমা', 'account_type' => 'asset', 'active' => false,
        ]);
        $payment = $this->payment('9000000000000000.09', 'nagad', 'EXACT-01');
        $this->post($receive, $payment)->assertSessionHasErrors('payment');
        $this->assertDatabaseCount('payments', 0);
        $this->assertDatabaseCount('journal_entries', 1);
        $this->assertDatabaseMissing('audit_logs', ['event_code' => 'payment.received']);

        DB::table('accounts')->where('id', $account)->update(['active' => true]);
        $this->post($receive, $payment)->assertSessionHasNoErrors();
        $this->get($show)->assertInertia(fn (AssertableInertia $page) => $page->where('payment.received', '9000000000000000.09')->where('payment.due', '0.01'));
        $this->get(route('invoices.index', ['due' => '1']))->assertInertia(fn (AssertableInertia $page) => $page->where('records.data.0.due', '0.01'));
        $this->post($receive, $this->payment('0.01'))->assertSessionHasNoErrors();
        $this->get($show)->assertInertia(fn (AssertableInertia $page) => $page->where('payment.received', '9000000000000000.10')->where('payment.due', '0.00'));
        $this->get(route('invoices.index', ['due' => '1']))->assertInertia(fn (AssertableInertia $page) => $page->has('records.data', 0));
    }

    public function test_a_payment_cannot_reference_an_invoice_from_another_branch(): void
    {
        [, $tenant, $branch] = $this->shop('payment-foreign-key');
        $invoice = $this->issueInvoice($tenant, $branch);
        $other = $this->branch($tenant);

        $this->expectException(QueryException::class);
        DB::table('payments')->insert([
            'tenant_id' => $tenant, 'branch_id' => $other, 'invoice_id' => $invoice, 'method' => 'cash',
            'amount' => '1.00', 'status' => 'succeeded', 'direction' => 'receipt', 'idempotency_key' => Str::uuid()->toString(),
        ]);
    }

    public function test_counter_sale_posts_a_service_invoice_once_and_uses_the_normal_payment_flow(): void
    {
        [, $tenant, $branch] = $this->shop('counter-sale', ['M13']);
        $service = $this->catalogService($tenant, '45.67');
        $second = $this->catalogService($tenant, '0.05', 'SMALL');
        $cashier = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $cashier->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($cashier, $tenant, 'cashier');
        $this->actingAs($cashier)->withSession(['workspace_branch' => $branch]);
        $this->get(route('jobs.create'))->assertForbidden();
        $this->get(route('invoices.counter'))->assertInertia(fn (AssertableInertia $page) => $page->component('CounterSale')->has('catalog.entries', 2));
        $input = $this->counterInput($branch, $service);
        $input['items'][] = ['service_id' => $second, 'quantity' => '0.333', 'quoted_price' => '0.05', 'quoted_unit' => 'hour'];
        $post = route('invoices.counter.post');
        $this->post($post, $input)->assertSessionHasNoErrors()->assertRedirect();
        $invoice = DB::table('invoices')->first();
        $show = route('invoices.show', $invoice->id);
        $this->post($post, [...$input, 'items' => array_reverse($input['items'])])->assertSessionHasNoErrors()->assertRedirect($show);
        $changed = $input;
        $changed['items'][0]['quantity'] = '2';
        $this->post($post, $changed)->assertSessionHasErrors('invoice');
        $this->assertDatabaseCount('service_jobs', 0);
        $this->assertDatabaseCount('invoices', 1);
        $this->assertDatabaseCount('invoice_items', 2);
        $this->assertDatabaseCount('journal_entries', 1);
        $this->assertDatabaseHas('invoices', ['id' => $invoice->id, 'customer_id' => null, 'service_job_id' => null, 'total' => '57.11']);
        $this->assertDatabaseHas('journal_lines', ['debit' => '57.11', 'credit' => '0.00']);
        $this->assertDatabaseHas('journal_lines', ['debit' => '0.00', 'credit' => '57.11']);
        $this->assertDatabaseHas('invoice_items', ['invoice_id' => $invoice->id, 'service_id' => $service, 'job_item_id' => null, 'unit_snapshot' => 'hour']);
        DB::table('services')->where('id', $service)->update(['unit' => 'sheet', 'name_en' => 'Renamed', 'base_price' => '60.00']);
        $this->post($post, $input)->assertSessionHasNoErrors()->assertRedirect($show);
        $this->get($show)->assertInertia(fn (AssertableInertia $page) => $page->where('jobNumber', null)->where('items.0.name_en', 'Printing')
            ->where('items.0.unit', 'hour')->where('items.0.price', '45.67')->where('items.0.total', '57.09')->where('items.1.total', '0.02')
            ->where('payment.due', '57.11'));

        $receive = route('invoices.receive', $invoice->id);
        $this->post($receive, $this->payment('20.11'))->assertSessionHasNoErrors();
        $this->get($show)->assertInertia(fn (AssertableInertia $page) => $page->where('payment.due', '37.00'));
        $this->post($receive, $this->payment('37.00'))->assertSessionHasNoErrors();
        $this->get($show)->assertInertia(fn (AssertableInertia $page) => $page->where('payment.due', '0.00')->has('payment.history.data', 2));
    }

    public function test_digital_refunds_are_scoped_to_the_receipt_and_preserve_balances_and_journal_history(): void
    {
        [$owner, $tenant, $branch] = $this->shop('refunds');
        $invoice = $this->issueInvoice($tenant, $branch);
        $show = route('invoices.show', $invoice);
        $receive = route('invoices.receive', $invoice);
        $original = $this->payment('57.09', 'bkash', 'in-01');
        $this->post($receive, $original)->assertSessionHasNoErrors();
        $receipt = DB::table('payments')->value('id');
        $form = route('invoices.refund.form', [$invoice, $receipt]);
        $post = route('invoices.refund.post', [$invoice, $receipt]);
        $refund = ['amount' => '২০.০৫', 'reference' => 'out-01', 'idempotency_key' => Str::uuid()->toString()];

        $this->get($show)->assertInertia(fn (AssertableInertia $page) => $page->where('payment.history.data.0.refundUrl', $form));
        $this->get($form)->assertInertia(fn (AssertableInertia $page) => $page->component('InvoiceRefund')
            ->where('available', '57.09')->where('method', 'bkash'));
        $this->withSession(['workspace_branch' => $this->branch($tenant)])->get($form)->assertNotFound();
        $this->post($post, $refund)->assertNotFound();
        $otherInvoice = $this->issueInvoice($tenant, $branch);
        $this->post(route('invoices.refund.post', [$otherInvoice, $receipt]), $refund)->assertNotFound();

        $cashier = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $cashier->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($cashier, $tenant, 'cashier');
        $this->actingAs($cashier)->get($show)->assertInertia(fn (AssertableInertia $page) => $page->where('payment.history.data.0.refundUrl', null));
        $this->get($form)->assertForbidden();
        $this->post($post, $refund)->assertForbidden();

        $this->actingAs($owner)->post($post, [...$refund, 'reference' => ''])->assertSessionHasErrors('reference');
        $this->post($post, [...$refund, 'reference' => 'IN-01'])->assertSessionHasErrors('reference')->assertSessionMissing('_old_input');
        $this->post($post, [...$refund, 'idempotency_key' => $original['idempotency_key']])->assertSessionHasErrors('refund');
        $this->post($post, $refund)->assertSessionHasNoErrors()->assertRedirect($show);
        $this->post($post, [...$refund, 'amount' => '20.05', 'reference' => 'OUT-01'])->assertSessionHasNoErrors()->assertRedirect($show);
        $this->post($post, [...$refund, 'amount' => '20.06'])->assertSessionHasErrors('refund');
        $this->post($receive, [...$refund, 'method' => 'bkash'])->assertSessionHasErrors('payment');
        $this->post($receive, $this->payment('20.05', 'bkash', 'out-01'))->assertSessionHasErrors('reference');
        $this->assertDatabaseCount('payments', 2);
        $refundId = DB::table('payments')->where('direction', 'refund')->value('id');
        $this->post(route('invoices.refund.post', [$invoice, $refundId]), $refund)->assertNotFound();
        $this->assertDatabaseHas('payments', ['id' => $refundId, 'reversal_of_id' => $receipt, 'external_ref' => 'OUT-01', 'amount' => '20.05']);
        $this->assertDatabaseHas('payments', ['id' => $receipt, 'direction' => 'receipt', 'status' => 'succeeded', 'amount' => '57.09']);
        $entry = DB::table('journal_entries')->where('source_type', 'refund')->first();
        $this->assertEquals(DB::table('journal_entries')->where('source_type', 'payment')->value('id'), $entry->reversal_of_id);
        $receivable = DB::table('accounts')->where('code', '1100')->value('id');
        $digital = DB::table('accounts')->where('code', '1010')->value('id');
        $this->assertDatabaseHas('journal_lines', ['journal_entry_id' => $entry->id, 'account_id' => $receivable, 'debit' => '20.05', 'credit' => '0.00']);
        $this->assertDatabaseHas('journal_lines', ['journal_entry_id' => $entry->id, 'account_id' => $digital, 'debit' => '0.00', 'credit' => '20.05']);
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'payment.refunded')->count());
        $this->get($show)->assertInertia(fn (AssertableInertia $page) => $page->where('payment.received', '37.04')->where('payment.due', '20.05')
            ->where('payment.history.data.0.direction', 'refund')->where('payment.history.data.0.receiptNumber', InvoicePayments::number($receipt)));
        $this->get(route('invoices.index', ['due' => '1']))->assertInertia(fn (AssertableInertia $page) => $page->where('records.data.1.due', '20.05'));

        $second = ['amount' => '37.05', 'reference' => 'OUT-02', 'idempotency_key' => Str::uuid()->toString()];
        $this->post($post, $second)->assertSessionHasErrors('amount');
        $this->post($post, [...$second, 'amount' => '37.04'])->assertSessionHasNoErrors();
        $this->get($form)->assertInertia(fn (AssertableInertia $page) => $page->where('available', '0.00'));
        $this->get($show)->assertInertia(fn (AssertableInertia $page) => $page->where('payment.due', '57.09')->where('payment.history.data.2.refundUrl', null));
        $this->post($receive, $this->payment('57.09'))->assertSessionHasNoErrors();
        $this->get($show)->assertInertia(fn (AssertableInertia $page) => $page->where('payment.due', '0.00'));
    }

    public function test_repeated_refunds_and_recollections_keep_large_invoice_balances_exact(): void
    {
        [, $tenant, $branch] = $this->shop('refund-exact');
        $invoice = $this->issueInvoice($tenant, $branch);
        $total = '9000000000000000.09';
        DB::table('invoices')->where('id', $invoice)->update(['total' => $total]);
        $receive = route('invoices.receive', $invoice);
        for ($cycle = 0; $cycle < 12; $cycle++) {
            $this->post($receive, $this->payment($total))->assertSessionHasNoErrors();
            $receipt = DB::table('payments')->where('direction', 'receipt')->max('id');
            $this->post(route('invoices.refund.post', [$invoice, $receipt]), [
                'amount' => $total, 'idempotency_key' => Str::uuid()->toString(),
            ])->assertSessionHasNoErrors();
        }
        $this->post($receive, $this->payment('9000000000000000.08'))->assertSessionHasNoErrors();
        $this->get(route('invoices.show', $invoice))->assertInertia(fn (AssertableInertia $page) => $page->where('payment.due', '0.01'));
        $this->get(route('invoices.index', ['due' => '1']))->assertInertia(fn (AssertableInertia $page) => $page->where('records.data.0.due', '0.01'));
    }

    public function test_jobs_waiting_for_a_bill_show_where_they_are_and_what_they_come_to_with_finished_work_first(): void
    {
        [, $tenant, $branch] = $this->shop('jobs-to-bill');
        $delivered = $this->createJob($tenant, $branch);
        $waiting = $this->createJob($tenant, $branch);
        $ready = $this->createJob($tenant, $branch);
        DB::table('service_jobs')->where('id', $delivered)->update(['status' => 'delivered']);
        DB::table('service_jobs')->where('id', $ready)->update(['status' => 'ready']);

        $this->withSession(['workspace_branch' => $branch])->get(route('invoices.jobs'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('records.data.0.id', $delivered)->where('records.data.0.status', 'delivered')->where('records.data.0.total', '57.09')
            ->where('records.data.1.id', $ready)->where('records.data.2.id', $waiting)->where('records.data.2.status', 'received'));
    }

    public function test_counted_units_take_whole_quantities_only(): void
    {
        [, $tenant, $branch] = $this->shop('whole-units');
        $this->withSession(['workspace_branch' => $branch]);
        $service = $this->catalogService($tenant, '45.67', 'PAGE', 'page');
        $sale = $this->counterInput($branch, $service);
        $sale['items'][0] = [...$sale['items'][0], 'quantity' => '1.5', 'quoted_unit' => 'page'];
        $job = ['branch_id' => $branch, 'submission' => Str::uuid()->toString(), 'priority' => 'normal',
            'items' => [['service_id' => $service, 'quantity' => '1.5', 'quoted_price' => '45.67']]];

        $this->post(route('invoices.counter.post'), $sale)->assertSessionHasErrors(['items.0.quantity' => __('jobs.whole_quantity', [], 'bn')]);
        $this->post(route('jobs.store'), $job)->assertSessionHasErrors(['items.0.quantity' => __('jobs.whole_quantity', [], 'bn')]);
        $this->assertDatabaseCount('invoices', 0);
        $this->assertDatabaseCount('service_jobs', 0);

        $sale['items'][0]['quantity'] = '২.০০';
        $this->post(route('invoices.counter.post'), $sale)->assertSessionHasNoErrors();
        $this->assertDatabaseHas('invoices', ['total' => '91.34']);
    }

    public function test_a_bill_can_be_typed_at_the_counter_with_no_service_list(): void
    {
        [, $tenant, $branch] = $this->shop('counter-typed');
        $this->withSession(['workspace_branch' => $branch]);
        $this->get(route('invoices.counter'))->assertInertia(fn (AssertableInertia $page) => $page->component('CounterSale')->has('catalog.entries', 0));
        $post = route('invoices.counter.post');
        $sale = ['branch_id' => $branch, 'submission' => Str::uuid()->toString(), 'items' => [
            ['label' => '  ল্যামিনেশন ', 'quantity' => '৩', 'quoted_price' => '২০.৫'],
            ['label' => 'Spiral binding', 'quantity' => '1', 'quoted_price' => '40'],
        ]];

        $this->post($post, $sale)->assertSessionHasNoErrors()->assertRedirect();
        $invoice = DB::table('invoices')->first();
        $this->assertDatabaseHas('invoices', ['id' => $invoice->id, 'total' => '101.50']);
        $this->assertDatabaseHas('invoice_items', ['invoice_id' => $invoice->id, 'service_id' => null, 'label_snapshot' => 'ল্যামিনেশন',
            'label_en_snapshot' => null, 'unit_snapshot' => 'item', 'unit_price' => '20.50', 'line_total' => '61.50']);
        $this->assertDatabaseCount('services', 0);
        $this->assertDatabaseCount('journal_entries', 1);

        $show = route('invoices.show', $invoice->id);
        $this->post($post, [...$sale, 'items' => array_reverse($sale['items'])])->assertSessionHasNoErrors()->assertRedirect($show);
        foreach (['label' => 'অন্য কিছু', 'quantity' => '4', 'quoted_price' => '21'] as $field => $value) {
            $changed = $sale;
            $changed['items'][0][$field] = $value;
            $this->post($post, $changed)->assertSessionHasErrors('invoice');
        }
        $this->assertDatabaseCount('invoices', 1);
    }

    public function test_listed_and_typed_lines_share_a_bill_and_an_incomplete_typed_line_is_refused(): void
    {
        [, $tenant, $branch] = $this->shop('counter-mixed');
        $this->withSession(['workspace_branch' => $branch]);
        $service = $this->catalogService($tenant, '45.67');
        $post = route('invoices.counter.post');
        $sale = $this->counterInput($branch, $service);
        $typed = ['label' => 'খাম', 'quantity' => '2', 'quoted_price' => '5'];

        foreach ([
            ['label' => '   ', 'field' => 'items.1.label'],
            ['quantity' => '1.5', 'field' => 'items.1.quantity'],
            ['quantity' => '0', 'field' => 'items.1.quantity'],
            ['quoted_price' => '', 'field' => 'items.1.quoted_price'],
            ['quoted_price' => '-5', 'field' => 'items.1.quoted_price'],
        ] as $wrong) {
            $field = $wrong['field'];
            unset($wrong['field']);
            $this->post($post, [...$sale, 'items' => [...$sale['items'], [...$typed, ...$wrong]]])->assertSessionHasErrors($field);
        }
        // A listed service still needs its unit, and cannot be renamed or repriced by typing.
        $this->post($post, [...$sale, 'items' => [array_diff_key($sale['items'][0], ['quoted_unit' => 0])]])->assertSessionHasErrors('items.0.quoted_unit');
        $this->post($post, [...$sale, 'items' => [[...$sale['items'][0], 'quoted_price' => '1']]])->assertSessionHasErrors('items.0.service_id');
        $this->assertDatabaseCount('invoices', 0);

        $this->post($post, [...$sale, 'items' => [...$sale['items'], $typed]])->assertSessionHasNoErrors();
        $this->assertDatabaseCount('invoice_items', 2);
        $this->assertDatabaseHas('invoice_items', ['service_id' => $service, 'label_snapshot' => 'প্রিন্ট কপি', 'unit_snapshot' => 'hour']);
        $this->assertDatabaseHas('invoice_items', ['service_id' => null, 'label_snapshot' => 'খাম', 'line_total' => '10.00']);
        // 1.25 hours at 45.67 is 57.09, and two envelopes at 5.
        $this->assertDatabaseHas('invoices', ['total' => '67.09']);
    }

    public function test_counter_sale_rejects_stale_catalog_quotes_and_wrong_branch(): void
    {
        [, $tenant, $branch] = $this->shop('counter-validation');
        $this->withSession(['workspace_branch' => $branch]);
        $service = $this->catalogService($tenant, '45.67');
        $post = route('invoices.counter.post');
        $sale = $this->counterInput($branch, $service);
        $changed = $sale;
        $changed['items'][0]['quoted_price'] = '0.01';
        $this->post($post, $changed)->assertSessionHasErrors('items.0.service_id')->assertSessionMissing('_old_input');
        $changed = $sale;
        $changed['items'][0]['quoted_unit'] = 'sheet';
        $this->post($post, $changed)->assertSessionHasErrors('items.0.service_id');
        $changed['items'][0]['quantity'] = '0';
        $this->post($post, $changed)->assertSessionHasErrors('items.0.quantity');
        $this->post($post, [...$sale, 'branch_id' => $this->branch($tenant)])->assertSessionHasErrors('branch_id');
        DB::table('service_categories')->where('tenant_id', $tenant)->update(['active' => false]);
        $this->post($post, $sale)->assertSessionHasErrors('items.0.service_id');
        $this->assertDatabaseCount('invoices', 0);
        $this->assertDatabaseCount('journal_entries', 0);
    }

    public function test_counter_lookup_and_posting_scope_customer_and_service_to_the_shop(): void
    {
        $url = route('invoices.counter');
        $this->get($url)->assertRedirect(route('login'));
        [, $tenant, $branch] = $this->shop('counter-scope', ['M12']);
        $this->get($url)->assertNotFound();
        $this->withSession(['workspace_branch' => $branch])->get($url)->assertForbidden();
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M13']])]);
        $service = $this->catalogService($tenant, '45.67');
        $customer = DB::table('customers')->insertGetId([
            'tenant_id' => $tenant, 'name' => 'Synthetic counter customer', 'phone' => '+8801700000001', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.counter', $url));
        $this->postJson(route('invoices.counter.lookup'), ['type' => 'customer', 'term' => '01700000001'])->assertOk()
            ->assertJsonPath('entries.0.id', $customer)->assertJsonPath('entries.0.phone', '•••• 0001');
        $sale = [...$this->counterInput($branch, $service), 'customer_id' => $customer];
        $this->post(route('invoices.counter.post'), $sale)->assertSessionHasNoErrors();
        $invoice = DB::table('invoices')->value('id');
        $this->get(route('invoices.show', $invoice))->assertInertia(fn (AssertableInertia $page) => $page->where('customer', 'Synthetic counter customer'));
        $otherBranch = $this->branch($tenant);
        $this->withSession(['workspace_branch' => $otherBranch])->post(route('invoices.counter.post'), [...$sale, 'branch_id' => $otherBranch])
            ->assertSessionHasErrors('invoice');
        $this->get(route('invoices.show', $invoice))->assertNotFound();

        [, $otherTenant, $foreignBranch] = $this->shop('counter-scope-other');
        $this->withSession(['workspace_branch' => $foreignBranch]);
        $foreignService = $this->catalogService($otherTenant, '45.67');
        $this->postJson(route('invoices.counter.lookup'), ['type' => 'customer', 'term' => '01700000001'])->assertOk()->assertJsonCount(0, 'entries');
        $this->post(route('invoices.counter.post'), [...$this->counterInput($foreignBranch, $foreignService), 'customer_id' => $customer])
            ->assertSessionHasErrors('customer_id');
        $this->post(route('invoices.counter.post'), $this->counterInput($foreignBranch, $service))->assertSessionHasErrors('items.0.service_id');
        $this->assertDatabaseCount('invoices', 1);
    }

    public function test_counter_and_job_invoices_use_one_number_sequence(): void
    {
        [, $tenant, $branch] = $this->shop('counter-numbering');
        $this->issueInvoice($tenant, $branch);
        $service = DB::table('services')->where('tenant_id', $tenant)->value('id');
        $this->post(route('invoices.counter.post'), $this->counterInput($branch, $service))->assertSessionHasNoErrors();
        $this->assertSame(['INV-00000001', 'INV-00000002'], DB::table('invoices')->where('tenant_id', $tenant)->orderBy('id')->pluck('invoice_no')->all());
        $this->assertDatabaseCount('service_jobs', 1);
    }

    public function test_a_posted_invoice_carries_the_shop_details_for_printing_and_a_preview_does_not(): void
    {
        [, $tenant, $branch] = $this->shop('invoice-print');
        DB::table('tenants')->where('id', $tenant)->update(['settings' => json_encode(['profile' => [
            'phone' => '01711000000', 'address_bn' => 'মিরপুর, ঢাকা', 'address_en' => 'Mirpur, Dhaka',
        ], 'branding' => ['color' => 'blue']])]);
        $job = $this->createJob($tenant, $branch);

        $this->get(route('invoices.preview', $job))->assertInertia(fn (AssertableInertia $page) => $page->where('letterhead', null));

        $this->post(route('invoices.post', $job))->assertSessionHasNoErrors();
        $invoice = DB::table('invoices')->value('id');
        $this->get(route('invoices.show', $invoice))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('letterhead.phone', '01711000000')->where('letterhead.address_bn', 'মিরপুর, ঢাকা')
            ->where('letterhead.address_en', 'Mirpur, Dhaka')->where('letterhead.logoUrl', null)
            ->where('shop.branch_bn', 'প্রধান শাখা')->has('payment.history'));
    }

    public function test_the_first_sales_migration_will_not_roll_back_over_invoices(): void
    {
        [, $tenant, $branch] = $this->shop('invoice-down-guard');
        $this->issueInvoice($tenant, $branch);

        try {
            $this->firstSalesMigration()->down();
            $this->fail('The rollback should have stopped while invoices exist.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('Invoices or journal entries exist', $exception->getMessage());
        }

        $this->assertDatabaseCount('invoices', 1);
        $this->assertDatabaseCount('invoice_items', 1);
        $this->assertDatabaseCount('journal_entries', 1);
        foreach (['invoices', 'invoice_items', 'journal_entries', 'journal_lines', 'accounts'] as $table) {
            $this->assertTrue(Schema::hasTable($table), $table.' must survive the refused rollback');
        }
    }

    public function test_the_first_sales_migration_still_rolls_back_when_nothing_was_sold(): void
    {
        // SQLite undoes DDL with the test transaction and ignores the foreign keys later migrations add. MySQL does neither,
        // so there this would drop real tables out of order; the CI job's migrate:rollback covers it in the right order.
        if (DB::getDriverName() !== 'sqlite') {
            $this->markTestSkipped('Dropping tables is only safe to test on SQLite.');
        }

        $this->firstSalesMigration()->down();

        foreach (['invoices', 'invoice_items', 'journal_entries', 'journal_lines', 'accounts'] as $table) {
            $this->assertFalse(Schema::hasTable($table), $table.' should be gone after a rollback with no data');
        }
    }

    private function firstSalesMigration(): object
    {
        return require database_path('migrations/2026_12_18_171442_create_sales_invoice_tables.php');
    }

    private function counterInput(int $branch, int $service): array
    {
        return ['branch_id' => $branch, 'submission' => Str::uuid()->toString(),
            'items' => [['service_id' => $service, 'quantity' => '১.২৫', 'quoted_price' => '45.67', 'quoted_unit' => 'hour']]];
    }

    /** @return array{amount: string, method: string, reference: ?string, idempotency_key: string} */
    private function payment(string $amount, string $method = 'cash', ?string $reference = null): array
    {
        return ['amount' => $amount, 'method' => $method, 'reference' => $reference, 'idempotency_key' => Str::uuid()->toString()];
    }

    private function issueInvoice(int $tenant, int $branch, string $price = '45.67'): int
    {
        $job = $this->createJob($tenant, $branch, $price);
        $this->post(route('invoices.post', $job))->assertSessionHasNoErrors()->assertRedirect();

        return DB::table('invoices')->where('service_job_id', $job)->value('id');
    }

    /** @return array{User, int, int} */
    private function shop(string $slug, array $modules = ['M12', 'M13']): array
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

        return [$owner, $tenant, $branch];
    }

    private function branch(int $tenant): int
    {
        return DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function createJob(int $tenant, int $branch, string $price = '45.67'): int
    {
        $service = DB::table('services')->where('tenant_id', $tenant)->value('id');
        $service ??= $this->catalogService($tenant, $price);
        $this->withSession(['workspace_branch' => $branch])->post(route('jobs.store'), [
            'branch_id' => $branch, 'submission' => Str::uuid()->toString(), 'priority' => 'normal',
            'items' => [['service_id' => $service, 'quantity' => '1.25', 'quoted_price' => $price]],
        ])->assertSessionHasNoErrors()->assertRedirect();

        return DB::table('service_jobs')->where('tenant_id', $tenant)->max('id');
    }

    private function catalogService(int $tenant, string $price, string $code = 'COPY', string $unit = 'hour'): int
    {
        $category = DB::table('service_categories')->where('tenant_id', $tenant)->where('code', 'PRINT')->value('id');
        $category ??= DB::table('service_categories')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'PRINT', 'name_bn' => 'প্রিন্ট', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);

        return DB::table('services')->insertGetId([
            'tenant_id' => $tenant, 'category_id' => $category, 'code' => $code, 'name_bn' => 'প্রিন্ট কপি', 'name_en' => 'Printing',
            'unit' => $unit, 'base_price' => $price, 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }
}
