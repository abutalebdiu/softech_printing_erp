<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use RuntimeException;
use Tests\TestCase;

class BankReconciliationTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->travelTo(Carbon::parse('2026-12-18 18:15:00', 'UTC'));
    }

    public function test_bank_receipts_and_refunds_move_to_matched_history_without_posting_money_again(): void
    {
        [$owner, $tenant, $branch] = $this->shop('bank-matching');
        $invoice = $this->invoice($tenant, $branch);
        $receipt = $this->receive($invoice, 'bank', '45.09', 'statement-in/01');
        $this->post(route('invoices.refund.post', [$invoice, $receipt]), [
            'amount' => '10.02', 'reference' => 'statement-out/02', 'idempotency_key' => Str::uuid()->toString(),
        ])->assertSessionHasNoErrors();
        $refund = DB::table('payments')->where('direction', 'refund')->value('id');
        $this->receive($invoice, 'cash', '1.00');
        $this->receive($invoice, 'bkash', '2.00', 'mobile-transfer');

        $pending = route('bank-reconciliation.index');
        $matched = route('bank-reconciliation.index', ['matched' => '1']);
        $review = route('bank-reconciliation.review', $receipt);
        $match = route('bank-reconciliation.confirm', $receipt);
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.bankReconciliation', $pending));
        $this->get($pending)->assertInertia(fn (AssertableInertia $page) => $page->component('BankReconciliation')->where('matched', false)
            ->has('records.data', 2)->where('records.data.0.direction', 'refund')->where('records.data.1.reviewUrl', $review));
        $this->get($review)->assertInertia(fn (AssertableInertia $page) => $page->component('BankReconciliationReview')
            ->where('today', '2026-12-19')->where('transfer.reference', 'STATEMENT-IN/01')->where('transfer.amount', '45.09')->where('confirmUrl', $match));
        $entries = DB::table('journal_entries')->count();
        $receiptMatch = ['reference' => 'statement-in/01', 'amount' => '৪৫.০৯', 'direction' => 'receipt', 'statement_date' => '2026-12-18'];
        $this->post($match, $receiptMatch)->assertSessionHasNoErrors()->assertRedirect($matched);
        $this->post($match, [...$receiptMatch, 'amount' => '45.09'])->assertSessionHasNoErrors()->assertRedirect($matched);
        $this->post($match, [...$receiptMatch, 'statement_date' => '2026-12-19'])->assertSessionHasErrors('statement_date');
        $this->get($review)->assertInertia(fn (AssertableInertia $page) => $page->where('transfer.statementDate', '2026-12-18')->where('confirmUrl', null));
        $this->assertDatabaseHas('bank_reconciliations', [
            'tenant_id' => $tenant, 'payment_id' => $receipt, 'statement_date' => '2026-12-18', 'confirmed_by' => $owner->id,
        ]);
        $this->get($pending)->assertInertia(fn (AssertableInertia $page) => $page->has('records.data', 1));
        $this->post(route('bank-reconciliation.confirm', $refund), [
            'reference' => 'statement-out/02', 'amount' => '10.02', 'direction' => 'refund', 'statement_date' => '2026-12-19',
        ])->assertSessionHasNoErrors()->assertRedirect($matched);
        $this->get($matched)->assertInertia(fn (AssertableInertia $page) => $page->where('matched', true)->has('records.data', 2)
            ->where('records.data.0.statementDate', '2026-12-19')->where('records.data.1.statementDate', '2026-12-18'));
        $this->assertDatabaseCount('bank_reconciliations', 2);
        $this->assertDatabaseCount('payments', 4);
        $this->assertDatabaseCount('journal_entries', $entries);
        $this->assertSame(2, DB::table('audit_logs')->where('event_code', 'payment.bank_reconciled')->count());
    }

    public function test_bank_statement_fields_must_match_exactly_before_confirmation(): void
    {
        [, $tenant, $branch] = $this->shop('bank-mismatch');
        $invoice = $this->invoice($tenant, $branch, '9000000000000000.09');
        $payment = $this->receive($invoice, 'bank', '9000000000000000.09', 'exact-in');
        $post = route('bank-reconciliation.confirm', $payment);
        $review = route('bank-reconciliation.review', $payment);

        $this->post($post, [])->assertRedirect($review)->assertSessionHasErrors(['reference', 'amount', 'direction', 'statement_date']);
        $this->post($post, [
            'reference' => 'another-transfer', 'amount' => '9000000000000000.08', 'direction' => 'refund', 'statement_date' => '2026-12-19',
        ])->assertRedirect($review)->assertSessionHasErrors([
            'reference' => __('bank_reconciliation.reference_mismatch'), 'amount' => __('bank_reconciliation.amount_mismatch'),
            'direction' => __('bank_reconciliation.direction_mismatch'),
        ])->assertSessionMissing('_old_input');
        $correct = ['reference' => 'exact-in', 'amount' => '9000000000000000.09', 'direction' => 'receipt', 'statement_date' => '2026-12-19'];
        $this->post($post, [...$correct, 'statement_date' => '2026-12-20'])->assertSessionHasErrors('statement_date');
        $this->assertDatabaseCount('bank_reconciliations', 0);
        $this->assertDatabaseMissing('audit_logs', ['event_code' => 'payment.bank_reconciled']);
        $this->post($post, $correct)->assertSessionHasNoErrors();
        $this->assertDatabaseHas('bank_reconciliations', ['payment_id' => $payment, 'statement_date' => '2026-12-19']);
    }

    public function test_reconciliation_requires_an_eligible_bank_transfer_and_accounting_access_in_the_selected_branch(): void
    {
        $this->get(route('bank-reconciliation.index'))->assertRedirect(route('login'));
        [$owner, $tenant, $branch] = $this->shop('bank-permissions');
        $invoice = $this->invoice($tenant, $branch);
        $bank = $this->receive($invoice, 'bank', '20.00', 'permission-test');
        $cash = $this->receive($invoice, 'cash', '20.00');
        $review = route('bank-reconciliation.review', $bank);
        $post = route('bank-reconciliation.confirm', $bank);
        $data = ['reference' => 'permission-test', 'amount' => '20.00', 'direction' => 'receipt', 'statement_date' => '2026-12-19'];
        $this->get(route('bank-reconciliation.review', $cash))->assertNotFound();
        $this->post(route('bank-reconciliation.confirm', $cash), $data)->assertNotFound();

        $otherBranch = DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $otherBranch])->get($review)->assertNotFound();
        $this->post($post, $data)->assertNotFound();
        $this->shop('bank-other-tenant');
        $this->get($review)->assertNotFound();
        $this->post($post, $data)->assertNotFound();

        $cashier = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $cashier->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($cashier, $tenant, 'cashier');
        $this->actingAs($cashier)->withSession(['workspace_branch' => $branch]);
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.bankReconciliation', null));
        $this->get(route('bank-reconciliation.index'))->assertForbidden();
        $this->get($review)->assertForbidden();
        $this->post($post, $data)->assertForbidden();

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => []])]);
        $this->actingAs($owner)->post($post, $data)->assertForbidden();
        $this->assertDatabaseCount('bank_reconciliations', 0);
    }

    public function test_confirmation_rolls_back_when_the_audit_cannot_be_recorded(): void
    {
        [, $tenant, $branch] = $this->shop('bank-audit');
        $transfer = $this->receive($this->invoice($tenant, $branch), 'bank', '20.00', 'audit-in');
        DB::listen(function (QueryExecuted $query): void {
            if (str_starts_with($query->sql, 'insert into') && in_array('payment.bank_reconciled', $query->bindings, true)) {
                throw new RuntimeException('Audit write failed');
            }
        });
        $this->post(route('bank-reconciliation.confirm', $transfer), [
            'reference' => 'audit-in', 'amount' => '20.00', 'direction' => 'receipt', 'statement_date' => '2026-12-19',
        ])->assertServerError();

        $this->assertDatabaseCount('bank_reconciliations', 0);
        $this->assertDatabaseHas('payments', ['id' => $transfer, 'status' => 'succeeded']);
        $this->assertDatabaseMissing('audit_logs', ['event_code' => 'payment.bank_reconciled']);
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

    private function invoice(int $tenant, int $branch, string $total = '100.00'): int
    {
        return DB::table('invoices')->insertGetId([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'invoice_no' => 'INV-00000001', 'state' => 'posted', 'issued_at' => now(),
            'subtotal' => $total, 'discount' => '0.00', 'tax' => '0.00', 'total' => $total, 'currency' => 'BDT',
        ]);
    }

    private function receive(int $invoice, string $method, string $amount, ?string $reference = null): int
    {
        $key = Str::uuid()->toString();
        $this->post(route('invoices.receive', $invoice), [
            'amount' => $amount, 'reference' => $reference, 'method' => $method, 'idempotency_key' => $key,
        ])->assertSessionHasNoErrors();

        return DB::table('payments')->where('idempotency_key', $key)->value('id');
    }
}
