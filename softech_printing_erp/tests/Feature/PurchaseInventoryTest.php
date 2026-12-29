<?php

namespace Tests\Feature;

use App\Cashbook;
use App\Models\User;
use App\TenantRoles;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class PurchaseInventoryTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_purchase_receipt_snapshots_cost_and_updates_branch_stock_once(): void
    {
        [, $tenant, $branch] = $this->shop('purchase-intake');
        $this->withSession(['workspace_branch' => $branch]);
        $supplier = $this->supplier($tenant, $branch);
        $paper = $this->product($tenant, $branch);
        $ink = $this->product($tenant, $branch, ['sku' => 'INK-01', 'name_en' => 'Ink', 'unit' => 'litre']);
        $this->postJson(route('inventory.purchases.lookup'), ['type' => 'product', 'term' => 'pap'])->assertOk()->assertJsonPath('entries.0.id', $paper);
        $this->get(route('inventory.purchases.create'))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('PurchaseReceiveForm')->has('suppliers.entries', 1)->has('products.entries', 2));

        $receive = route('inventory.purchases.receive');
        $input = $this->receipt($branch, $supplier, $paper);
        $input['items'][] = ['product_id' => $ink, 'quantity' => '0.333', 'unit_cost' => '0.05', 'unit' => 'litre'];
        $this->post($receive, $input)->assertSessionHasNoErrors()->assertRedirect();
        $purchase = DB::table('purchases')->first();
        $url = route('inventory.purchases.show', $purchase->id);
        $this->post($receive, [...$input, 'items' => array_reverse($input['items'])])->assertSessionHasNoErrors()->assertRedirect($url);
        $changed = $input;
        $changed['items'][0]['quantity'] = '1.251';
        $this->post($receive, $changed)->assertSessionHasErrors('inventory');
        $this->assertDatabaseHas('purchases', ['id' => $purchase->id, 'branch_id' => $branch, 'total' => '57.11', 'journal_entry_id' => null, 'state' => 'received']);
        $this->assertDatabaseCount('purchases', 1);
        $this->assertDatabaseCount('purchase_items', 2);
        $this->assertDatabaseCount('stock_movements', 2);
        $this->assertDatabaseCount('journal_entries', 0);
        $this->assertDatabaseHas('stock_movements', ['product_id' => $paper, 'quantity_delta' => '1.250', 'unit_cost' => '45.67']);
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'purchase.received')->count());
        $this->get(route('inventory.stock'))->assertInertia(fn (AssertableInertia $page) => $page->where('records.data.0.onHand', '0.333')
            ->where('records.data.1.onHand', '1.250')->where('records.data.1.low', true));

        $this->put(route('inventory.suppliers.update', $supplier), ['branch_id' => $branch, 'name' => 'Renamed supplier'])->assertSessionHasNoErrors();
        $this->put(route('inventory.products.update', $paper), $this->productInput($branch, ['name_en' => 'New name']))->assertSessionHasNoErrors();
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page->where('supplier', 'Synthetic supplier')->where('items.0.name_en', 'Paper')
            ->where('items.0.total', '57.09')->where('items.1.total', '0.02'));

        $other = $this->branch($tenant);
        $this->withSession(['workspace_branch' => $other])->get(route('inventory.stock'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('records.data.0.onHand', '0.000')->where('records.data.1.onHand', '0.000'));
        $this->get(route('inventory.purchases.index'))->assertInertia(fn (AssertableInertia $page) => $page->has('records.data', 0));
        $this->get($url)->assertNotFound();
        $this->post($receive, $input)->assertSessionHasErrors('branch_id');
    }

    public function test_a_wrong_receipt_is_voided_once_and_its_goods_leave_stock(): void
    {
        [, $tenant, $branch] = $this->shop('purchase-void');
        $this->withSession(['workspace_branch' => $branch]);
        $supplier = $this->supplier($tenant, $branch);
        $paper = $this->product($tenant, $branch);
        $this->post(route('inventory.purchases.receive'), $this->receipt($branch, $supplier, $paper))->assertSessionHasNoErrors();
        $purchase = DB::table('purchases')->value('id');
        $void = route('inventory.purchases.void', $purchase);
        $reason = ['branch_id' => $branch, 'reason' => 'Wrong unit cost'];

        // Some of it has been used: the goods cannot leave stock twice.
        $this->post(route('inventory.stock.post', $paper), $this->movement($branch, 'issue', '1.000', $this->revision($branch, $paper)))->assertSessionHasNoErrors();
        $this->post($void, $reason)->assertSessionHasErrors('reason');
        $this->assertDatabaseHas('purchases', ['id' => $purchase, 'state' => 'received']);

        // The right receipt is added first, then the wrong one can go.
        $this->post(route('inventory.purchases.receive'), $this->receipt($branch, $supplier, $paper))->assertSessionHasNoErrors();
        $this->post($void, ['branch_id' => $branch, 'reason' => ''])->assertSessionHasErrors('reason');
        $this->post($void, $reason)->assertSessionHasNoErrors()->assertRedirect(route('inventory.purchases.show', $purchase));
        $this->post($void, $reason)->assertSessionHasNoErrors();

        $this->assertDatabaseHas('purchases', ['id' => $purchase, 'state' => 'void', 'void_reason' => 'Wrong unit cost']);
        $this->assertSame(1, DB::table('stock_movements')->where('movement_type', 'purchase_void')->count());
        $this->assertDatabaseHas('stock_movements', ['movement_type' => 'purchase_void', 'quantity_delta' => '-1.250', 'balance_before' => '1.500']);
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'purchase.voided')->count());
        $this->get(route('inventory.stock'))->assertInertia(fn (AssertableInertia $page) => $page->where('records.data.0.onHand', '0.250'));
        $this->get(route('reports.income-expense'))->assertInertia(fn (AssertableInertia $page) => $page->where('purchases', '57.09'));
        $this->get(route('inventory.purchases.show', $purchase))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('voided.reason', 'Wrong unit cost')->where('voidUrl', null));
        $this->get(route('inventory.stock.show', $paper))->assertOk();
    }

    public function test_blocked_items_and_archived_suppliers_leave_no_partial_receipt(): void
    {
        [, $tenant, $branch] = $this->shop('purchase-validation');
        $this->withSession(['workspace_branch' => $branch]);
        $supplier = $this->supplier($tenant, $branch);
        $paper = $this->product($tenant, $branch);
        $receive = route('inventory.purchases.receive');
        $input = $this->receipt($branch, $supplier, $paper);
        $wrong = $input;
        $wrong['items'][] = ['product_id' => 99999, 'quantity' => '1.000', 'unit_cost' => '1.00', 'unit' => 'item'];
        $this->post($receive, $wrong)->assertSessionHasErrors('items.1.product_id');
        $wrong = $input;
        $wrong['items'][0]['unit'] = 'box';
        $this->post($receive, $wrong)->assertSessionHasErrors('items.0.product_id');
        $wrong['items'][0]['quantity'] = '0';
        $this->post($receive, $wrong)->assertSessionHasErrors('items.0.quantity');
        $this->post(route('inventory.suppliers.state', [$supplier, 'archive']), ['branch_id' => $branch])->assertSessionHasNoErrors();
        $this->post($receive, $input)->assertSessionHasErrors('supplier_id');
        $this->assertDatabaseCount('purchases', 0);
        $this->assertDatabaseCount('stock_movements', 0);

        $this->post(route('inventory.suppliers.state', [$supplier, 'restore']), ['branch_id' => $branch])->assertSessionHasNoErrors();
        $this->post($receive, $input)->assertSessionHasNoErrors();
        $this->put(route('inventory.products.update', $paper), $this->productInput($branch, ['unit' => 'box']))->assertSessionHasErrors('unit');
        $this->post(route('inventory.products.store'), $this->productInput($branch, ['sku' => 'pap-01']))->assertSessionHasErrors('sku');
        $this->put(route('inventory.products.update', $paper), $this->productInput($branch, ['active' => false]))->assertSessionHasNoErrors();
        $this->post($receive, [...$input, 'receiving_key' => Str::uuid()->toString()])->assertSessionHasErrors('items.0.product_id');
        $this->assertDatabaseCount('purchases', 1);
    }

    public function test_inventory_roles_entitlement_and_tenant_scope_are_enforced(): void
    {
        $stock = route('inventory.stock');
        $this->get($stock)->assertRedirect(route('login'));
        [$owner, $tenant, $branch] = $this->shop('purchase-access', []);
        $this->get($stock)->assertNotFound();
        $this->withSession(['workspace_branch' => $branch])->get($stock)->assertForbidden();
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M13']])]);
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.inventory', $stock));
        $supplier = $this->supplier($tenant, $branch);
        $product = $this->product($tenant, $branch);
        $cashier = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $cashier->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($cashier, $tenant, 'cashier');
        $this->actingAs($cashier)->get($stock)->assertForbidden();
        $this->post(route('inventory.purchases.receive'), $this->receipt($branch, $supplier, $product))->assertForbidden();

        [, $otherTenant, $otherBranch] = $this->shop('purchase-other');
        $this->withSession(['workspace_branch' => $otherBranch]);
        $otherProduct = $this->product($otherTenant, $otherBranch);
        $otherSupplier = $this->supplier($otherTenant, $otherBranch);
        $this->get(route('inventory.suppliers.edit', $supplier))->assertNotFound();
        $this->get(route('inventory.products.edit', $product))->assertNotFound();
        $this->post(route('inventory.purchases.receive'), $this->receipt($otherBranch, $supplier, $otherProduct))->assertSessionHasErrors('supplier_id');
        $this->post(route('inventory.purchases.receive'), $this->receipt($otherBranch, $otherSupplier, $product))->assertSessionHasErrors('items.0.product_id');
        $this->actingAs($owner)->get($stock)->assertNotFound();
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_database_rejects_a_receipt_movement_in_another_branch(): void
    {
        [, $tenant, $branch] = $this->shop('purchase-stock-key');
        $this->withSession(['workspace_branch' => $branch]);
        $supplier = $this->supplier($tenant, $branch);
        $product = $this->product($tenant, $branch);
        $this->post(route('inventory.purchases.receive'), $this->receipt($branch, $supplier, $product))->assertSessionHasNoErrors();
        $wrongBranch = $this->branch($tenant);
        $this->expectException(QueryException::class);
        DB::table('stock_movements')->update(['branch_id' => $wrongBranch]);
    }

    public function test_stock_issues_use_current_branch_balance_and_replay_without_decrementing_twice(): void
    {
        [, $tenant, $branch] = $this->shop('stock-issues');
        $this->withSession(['workspace_branch' => $branch]);
        $supplier = $this->supplier($tenant, $branch);
        $product = $this->product($tenant, $branch);
        $this->post(route('inventory.purchases.receive'), $this->receipt($branch, $supplier, $product))->assertSessionHasNoErrors();
        $receipt = DB::table('purchases')->value('id');
        $post = route('inventory.stock.post', $product);
        $show = route('inventory.stock.show', $product);
        $issue = $this->movement($branch, 'issue', '০.২৫০', $this->revision($branch, $product));

        $this->post($post, $issue)->assertSessionHasNoErrors()->assertRedirect($show);
        $this->post($post, [...$issue, 'quantity' => '0.25'])->assertSessionHasNoErrors()->assertRedirect($show);
        $this->post($post, [...$issue, 'reason' => 'Different reason'])->assertSessionHasErrors('inventory');
        $this->post($post, $this->movement($branch, 'issue', '1.001', '0'))->assertSessionHasErrors('quantity');
        $this->post($post, $this->movement($branch, 'issue', '0', '0'))->assertSessionHasErrors('quantity');
        $this->get($show)->assertInertia(fn (AssertableInertia $page) => $page->component('ProductStockMovements')->where('stock.onHand', '1.000')
            ->has('movements.data', 2)->where('movements.data.0.quantity', '-0.250')->where('movements.data.0.before', '1.250')
            ->where('movements.data.0.after', '1.000')->where('movements.data.0.reason', 'Synthetic movement')
            ->where('movements.data.1.receipt.url', route('inventory.purchases.show', $receipt)));
        $this->assertDatabaseCount('stock_movements', 2);
        $this->assertDatabaseCount('journal_entries', 0);
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'stock.issued')->count());
    }

    public function test_stock_counts_reject_stale_observations_and_record_only_the_difference(): void
    {
        [, $tenant, $branch] = $this->shop('stock-counts');
        $this->withSession(['workspace_branch' => $branch]);
        $supplier = $this->supplier($tenant, $branch);
        $product = $this->product($tenant, $branch);
        $post = route('inventory.stock.post', $product);
        $show = route('inventory.stock.show', $product);
        $stale = $this->movement($branch, 'count', '0.500', '0');
        $this->post(route('inventory.purchases.receive'), $this->receipt($branch, $supplier, $product))->assertSessionHasNoErrors();
        $this->post($post, $stale)->assertSessionHasErrors('revision')->assertSessionMissing('_old_input');
        $this->assertDatabaseCount('stock_movements', 1);

        $count = $this->movement($branch, 'count', '0.750', $this->revision($branch, $product));
        $this->post($post, $count)->assertSessionHasNoErrors()->assertRedirect($show);
        $this->post($post, $count)->assertSessionHasNoErrors()->assertRedirect($show);
        $this->assertDatabaseHas('stock_movements', ['movement_type' => 'count_adjustment', 'quantity_delta' => '-0.500', 'balance_before' => '1.250']);
        $up = $this->movement($branch, 'count', '2.125', $this->revision($branch, $product));
        $this->post($post, $up)->assertSessionHasNoErrors();
        $this->assertDatabaseHas('stock_movements', ['movement_type' => 'count_adjustment', 'quantity_delta' => '1.375', 'balance_before' => '0.750']);
        $this->post($post, $this->movement($branch, 'count', '0.000', $this->revision($branch, $product)))->assertSessionHasNoErrors();
        $this->post($post, $this->movement($branch, 'count', '0.000', $this->revision($branch, $product)))->assertSessionHasNoErrors();
        $this->get($show)->assertInertia(fn (AssertableInertia $page) => $page->where('stock.onHand', '0.000')->has('movements.data', 4));
    }

    public function test_manual_movements_and_replays_are_isolated_to_the_selected_branch(): void
    {
        [, $tenant, $branch] = $this->shop('stock-isolation');
        $this->withSession(['workspace_branch' => $branch]);
        $product = $this->product($tenant, $branch);
        $post = route('inventory.stock.post', $product);
        $show = route('inventory.stock.show', $product);
        $count = $this->movement($branch, 'count', '3.500', '0');
        $this->post($post, $count)->assertSessionHasNoErrors();
        $other = $this->branch($tenant);
        $this->withSession(['workspace_branch' => $other]);
        $this->get($show)->assertInertia(fn (AssertableInertia $page) => $page->where('stock.onHand', '0.000')->has('movements.data', 0));
        $this->post($post, $count)->assertSessionHasErrors('branch_id');
        $this->post($post, [...$count, 'branch_id' => $other])->assertSessionHasErrors('inventory');
        $this->post($post, $this->movement($other, 'issue', '0.100', '0'))->assertSessionHasErrors('quantity');
        $this->post($post, $this->movement($other, 'count', '1.000', '0'))->assertSessionHasNoErrors();
        $this->get($show)->assertInertia(fn (AssertableInertia $page) => $page->where('stock.onHand', '1.000')->has('movements.data', 1));
        $this->withSession(['workspace_branch' => $branch])->get($show)
            ->assertInertia(fn (AssertableInertia $page) => $page->where('stock.onHand', '3.500')->has('movements.data', 1));

        [, , $foreign] = $this->shop('stock-isolation-other');
        $this->withSession(['workspace_branch' => $foreign])->get($show)->assertNotFound();
        $this->post($post, $this->movement($foreign, 'count', '10.000', '0'))->assertNotFound();
        $this->assertDatabaseCount('stock_movements', 2);
    }

    private function revision(int $branch, int $product): string
    {
        return (string) (DB::table('stock_movements')->where('branch_id', $branch)->where('product_id', $product)->max('id') ?? 0);
    }

    private function movement(int $branch, string $action, string $quantity, string $revision): array
    {
        return ['branch_id' => $branch, 'action' => $action, 'quantity' => $quantity, 'unit' => 'ream',
            'reason' => 'Synthetic movement', 'submission' => Str::uuid()->toString(), 'revision' => $revision];
    }

    private function receipt(int $branch, int $supplier, int $product): array
    {
        return ['branch_id' => $branch, 'supplier_id' => $supplier, 'received_on' => Cashbook::today(),
            'receiving_key' => Str::uuid()->toString(), 'reference' => 'SUP-FIXTURE',
            'items' => [['product_id' => $product, 'quantity' => '১.২৫০', 'unit_cost' => '৪৫.৬৭', 'unit' => 'ream']]];
    }

    private function productInput(int $branch, array $overrides = []): array
    {
        return ['branch_id' => $branch, 'sku' => 'PAP-01', 'name_bn' => 'কাগজ', 'name_en' => 'Paper', 'unit' => 'ream', 'reorder_qty' => '২', 'active' => true, ...$overrides];
    }

    private function product(int $tenant, int $branch, array $overrides = []): int
    {
        $input = $this->productInput($branch, $overrides);
        $this->post(route('inventory.products.store'), $input)->assertSessionHasNoErrors()->assertRedirect(route('inventory.stock'));

        return DB::table('products')->where('tenant_id', $tenant)->where('sku', $input['sku'])->value('id');
    }

    private function supplier(int $tenant, int $branch): int
    {
        $this->post(route('inventory.suppliers.store'), ['branch_id' => $branch, 'name' => 'Synthetic supplier', 'phone' => '০১৭০০০০০০০১'])
            ->assertSessionHasNoErrors()->assertRedirect(route('inventory.suppliers.index'));

        return DB::table('suppliers')->where('tenant_id', $tenant)->value('id');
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

    private function branch(int $tenant): int
    {
        return DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
    }
}
