<?php

namespace Tests\Feature;

use App\Cashbook;
use App\Models\User;
use App\TenantRoles;
use App\Xlsx;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;
use ZipArchive;

/** A shop takes everything it wrote down with it, in one Excel file. */
class ShopDataExportTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->travelTo(Carbon::parse('2026-12-27 06:00:00', 'UTC'));
    }

    public function test_the_owner_downloads_every_kind_of_record_also_after_the_plan_has_run_out(): void
    {
        [$owner, $tenant, $branch] = $this->busyShop('mine', 'Mine');
        $this->busyShop('theirs', 'Theirs');
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->get(route('manage.settings.edit', 'mine'))->assertInertia(fn (AssertableInertia $page) => $page->where('dataUrl', route('manage.data', 'mine')));
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()->subDay()]);
        $this->get(route('subscription.show'))->assertInertia(fn (AssertableInertia $page) => $page->where('dataUrl', route('manage.data', 'mine')));

        $sheets = $this->sheets($this->get(route('manage.data', 'mine')));

        $this->assertCount(14, $sheets);
        [$customers, $invoices, $dues, $lines, $payments, $jobs, $services, $expenses, $purchases, $stock, $staff, $workers, $attendance, $salaries] = $sheets;
        $this->assertStringContainsString('Mine customer', $customers);
        $this->assertStringContainsString('01712-345678', $customers);
        $this->assertStringContainsString('INV-00000001', $invoices);
        $this->assertStringContainsString('<v>37.09</v>', $dues);
        $this->assertStringContainsString('<v>57.09</v>', $lines);
        $this->assertStringContainsString('<v>20.00</v>', $payments);
        $this->assertStringContainsString('JOB-', $jobs);
        $this->assertStringContainsString('প্রিন্ট কপি', $services);
        $this->assertStringContainsString('Synthetic supplies', $expenses);
        $this->assertStringContainsString('Synthetic supplier', $purchases);
        $this->assertStringContainsString('<v>1.250</v>', $stock);
        $this->assertStringContainsString($owner->email, $staff);
        $this->assertStringContainsString('Mine worker', $workers);
        $this->assertStringContainsString('উপস্থিত', $attendance);
        $this->assertStringContainsString('<v>5.50</v>', $salaries);
        foreach ($sheets as $sheet) {
            $this->assertStringNotContainsString('Theirs', $sheet);
        }
        $this->assertDatabaseHas('audit_logs', ['event_code' => 'shop.data_exported', 'tenant_id' => $tenant, 'user_id' => $owner->id]);
    }

    public function test_nobody_else_takes_a_shops_data(): void
    {
        [, $tenant, $branch] = $this->busyShop('guarded', 'Guarded');
        [$stranger, , $elsewhere] = $this->busyShop('other', 'Other');
        $cashier = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $cashier->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($cashier, $tenant, 'manager');

        $this->actingAs($cashier)->withSession(['workspace_branch' => $branch])->get(route('manage.data', 'guarded'))->assertNotFound();
        $this->actingAs($stranger)->withSession(['workspace_branch' => $elsewhere])->get(route('manage.data', 'guarded'))->assertNotFound();
        $this->get(route('admin.shops.data', 'guarded'))->assertForbidden();
        $this->signInPlatform(['platform_shop_reviewer' => true]);
        $this->get(route('admin.shops.data', 'guarded'))->assertForbidden();

        $this->signInPlatform(['platform_super_admin' => true]);
        $this->assertStringContainsString('Guarded customer', $this->sheets($this->get(route('admin.shops.data', 'guarded')))[0]);
    }

    /** @return list<string> the XML of each sheet, in order */
    private function sheets(TestResponse $response): array
    {
        $response->assertOk()->assertHeader('Content-Type', Xlsx::MIME);
        $this->assertStringContainsString('-data-2026-12-27.xlsx', (string) $response->headers->get('Content-Disposition'));
        $path = tempnam(sys_get_temp_dir(), 'test');
        file_put_contents($path, $response->streamedContent());
        $zip = new ZipArchive;
        $this->assertTrue($zip->open($path));
        $sheets = [];
        for ($number = 1; ($xml = $zip->getFromName('xl/worksheets/sheet'.$number.'.xml')) !== false; $number++) {
            $sheets[] = $xml;
        }
        $zip->close();
        unlink($path);

        return $sheets;
    }

    /** @return array{User, int, int} */
    private function busyShop(string $slug, string $label): array
    {
        auth()->guard('web')->logout();
        $owner = User::factory()->create();
        $this->flushSession()->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => $label.' shop', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertSessionHasNoErrors();
        $tenant = (int) DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = (int) DB::table('branches')->where('tenant_id', $tenant)->value('id');
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00', 'term_days' => 30,
            'branch_limit' => 2, 'staff_limit' => 5, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDays(5), 'ends_at' => now()->addDays(3),
            'terms_snapshot' => json_encode(['modules' => ['M02', 'M12', 'M13']]), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('customers')->insert([
            'tenant_id' => $tenant, 'name' => $label.' customer', 'phone' => '01712345678', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $branch]);

        $category = DB::table('service_categories')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'PRINT', 'name_bn' => 'প্রিন্ট', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $service = DB::table('services')->insertGetId([
            'tenant_id' => $tenant, 'category_id' => $category, 'code' => 'COPY', 'name_bn' => 'প্রিন্ট কপি', 'name_en' => 'Printing',
            'unit' => 'hour', 'base_price' => '45.67', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->post(route('jobs.store'), [
            'branch_id' => $branch, 'submission' => Str::uuid()->toString(), 'priority' => 'normal',
            'items' => [['service_id' => $service, 'quantity' => '1.25', 'quoted_price' => '45.67']],
        ])->assertSessionHasNoErrors();
        $job = DB::table('service_jobs')->where('tenant_id', $tenant)->max('id');
        $this->post(route('invoices.post', $job))->assertSessionHasNoErrors();
        $this->post(route('invoices.receive', DB::table('invoices')->where('tenant_id', $tenant)->value('id')), [
            'amount' => '20.00', 'method' => 'cash', 'reference' => null, 'idempotency_key' => Str::uuid()->toString(),
        ])->assertSessionHasNoErrors();
        $this->post(route('expenses.post'), [
            'branch_id' => $branch, 'idempotency_key' => Str::uuid()->toString(), 'category' => '5100',
            'description' => 'Synthetic supplies', 'expense_date' => Cashbook::today(), 'amount' => '10.20', 'method' => 'cash',
        ])->assertSessionHasNoErrors();
        $this->post(route('inventory.suppliers.store'), ['branch_id' => $branch, 'name' => 'Synthetic supplier'])->assertSessionHasNoErrors();
        $this->post(route('inventory.products.store'), [
            'branch_id' => $branch, 'sku' => 'PAP-01', 'name_bn' => 'কাগজ', 'name_en' => 'Paper', 'unit' => 'ream', 'reorder_qty' => '2', 'active' => true,
        ])->assertSessionHasNoErrors();
        $this->post(route('inventory.purchases.receive'), [
            'branch_id' => $branch, 'supplier_id' => DB::table('suppliers')->where('tenant_id', $tenant)->value('id'),
            'received_on' => Cashbook::today(), 'receiving_key' => Str::uuid()->toString(), 'reference' => 'SUP-1',
            'items' => [['product_id' => DB::table('products')->where('tenant_id', $tenant)->value('id'), 'quantity' => '1.250', 'unit_cost' => '45.67', 'unit' => 'ream']],
        ])->assertSessionHasNoErrors();

        $this->post(route('payroll.employees.store'), ['name' => $label.' worker', 'monthly_salary' => '9000'])->assertSessionHasNoErrors();
        $worker = (int) DB::table('employees')->where('tenant_id', $tenant)->value('id');
        $this->put(route('payroll.attendance.save'), ['date' => Cashbook::today(), 'marks' => [$worker => 'present']])->assertSessionHasNoErrors();
        $this->post(route('payroll.advance', $worker), [
            'amount' => '5.50', 'date' => Cashbook::today(), 'method' => 'cash', 'idempotency_key' => Str::uuid()->toString(), 'confirm_drawer' => true,
        ])->assertSessionHasNoErrors();

        return [$owner, $tenant, $branch];
    }

    /** @param array<string, bool> $capabilities */
    private function signInPlatform(array $capabilities): User
    {
        auth()->guard('web')->logout();
        $member = User::factory()->create([...$capabilities, 'two_factor_secret' => (new Google2FA)->generateSecretKey()]);
        $otp = (new Google2FA)->getCurrentOtp($member->two_factor_secret);
        $this->flushSession()->actingAs($member)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $otp])
            ->assertSessionHasNoErrors()->assertRedirect();
        $this->actingAs($member->fresh());

        return $member;
    }
}
