<?php

namespace Tests\Feature;

use App\Models\User;
use App\SalesReports;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class SalesReportsTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->travelTo(Carbon::parse('2026-12-18 17:59:59', 'UTC'));
    }

    public function test_daily_report_counts_bills_receipts_and_refunds_on_their_dhaka_days(): void
    {
        [, $tenant, $branch] = $this->shop('sales-report-days');
        $service = $this->service($tenant, '40.10');

        // 23:59:59 on 18 December in Dhaka.
        $older = $this->sale($branch, $service);
        $this->receive($older, '10.00');

        // 00:00:00 on 19 December in Dhaka.
        $this->travelTo(Carbon::parse('2026-12-18 18:00:00', 'UTC'));
        $second = $this->sale($branch, $service);
        $cashReceipt = $this->receive($second, '15.00');
        $this->post(route('invoices.refund.post', [$second, $cashReceipt]), ['amount' => '3.00', 'idempotency_key' => Str::uuid()->toString()])->assertSessionHasNoErrors();
        $this->receive($second, '5.00', 'bkash', 'BK123');

        // 23:59:59 on 19 December in Dhaka.
        $this->travelTo(Carbon::parse('2026-12-19 17:59:59', 'UTC'));
        $this->sale($branch, $service);
        $this->receive($older, '20.00');

        // 00:00:00 on 20 December in Dhaka.
        $this->travelTo(Carbon::parse('2026-12-19 18:00:00', 'UTC'));
        $this->sale($branch, $service);

        $this->get(route('reports.sales', ['from' => '2026-12-19', 'to' => '2026-12-19']))
            ->assertInertia(fn (AssertableInertia $page) => $page->component('SalesReport')
                ->where('from', '2026-12-19')->where('to', '2026-12-19')->where('today', '2026-12-20')
                ->where('totals', ['invoices' => 2, 'sales' => '80.20', 'voided' => '0.00', 'voidedBills' => 0, 'received' => '40.00', 'refunded' => '3.00', 'net' => '37.00', 'stillDue' => '63.20'])
                ->has('methods', 2)->where('methods.0', ['method' => 'cash', 'received' => '35.00', 'refunded' => '3.00', 'net' => '32.00'])
                ->where('methods.1', ['method' => 'bkash', 'received' => '5.00', 'refunded' => '0.00', 'net' => '5.00'])
                ->has('days', 1)->where('days.0', ['date' => '2026-12-19', 'invoices' => 2, 'sales' => '80.20', 'voided' => '0.00', 'net' => '37.00']));

        $this->get(route('reports.sales', ['from' => '2026-12-18', 'to' => '2026-12-19']))
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('totals', ['invoices' => 3, 'sales' => '120.30', 'voided' => '0.00', 'voidedBills' => 0, 'received' => '50.00', 'refunded' => '3.00', 'net' => '47.00', 'stillDue' => '73.30'])
                ->has('days', 2)->where('days.0.date', '2026-12-19')->where('days.1', ['date' => '2026-12-18', 'invoices' => 1, 'sales' => '40.10', 'voided' => '0.00', 'net' => '10.00']));

        $this->get(route('reports.sales'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('from', '2026-12-20')->where('to', '2026-12-20')
            ->where('totals', ['invoices' => 1, 'sales' => '40.10', 'voided' => '0.00', 'voidedBills' => 0, 'received' => '0.00', 'refunded' => '0.00', 'net' => '0.00', 'stillDue' => '40.10'])
            ->has('methods', 0)->has('days', 1));

        $this->get(route('reports.sales', ['from' => '2026-12-01', 'to' => '2026-12-17']))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('totals', ['invoices' => 0, 'sales' => '0.00', 'voided' => '0.00', 'voidedBills' => 0, 'received' => '0.00', 'refunded' => '0.00', 'net' => '0.00', 'stillDue' => '0.00'])
            ->has('methods', 0)->has('days', 0));
    }

    public function test_daily_report_adds_large_amounts_exactly(): void
    {
        [, $tenant, $branch] = $this->shop('sales-report-precision');
        $service = $this->service($tenant, '9000000000000000.09');
        $this->sale($branch, $service);
        $this->sale($branch, $service);
        $this->sale($branch, $this->service($tenant, '0.01', 'TINY'));

        $this->get(route('reports.sales'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('totals.sales', '18000000000000000.19')->where('totals.stillDue', '18000000000000000.19')->where('totals.invoices', 3));
    }

    public function test_period_must_be_ordered_not_in_the_future_and_no_longer_than_a_year(): void
    {
        $this->shop('sales-report-period');
        $url = route('reports.sales');
        $this->get(route('reports.sales', ['from' => '2026-12-18', 'to' => '2026-12-17']))
            ->assertRedirect($url)->assertSessionHasErrors(['to' => __('sales_reports.date_order')]);
        $this->get(route('reports.sales', ['from' => 'invalid', 'to' => '2026-12-18']))->assertRedirect($url)->assertSessionHasErrors(['from']);
        $this->get(route('reports.sales', ['from' => '2026-12-18', 'to' => '2026-12-19']))->assertRedirect($url)->assertSessionHasErrors(['to']);
        $this->get(route('reports.sales', ['from' => '2025-12-17', 'to' => '2026-12-18']))
            ->assertRedirect($url)->assertSessionHasErrors(['to' => __('sales_reports.too_long', ['days' => SalesReports::MAX_DAYS])]);
        $this->get(route('reports.sales', ['from' => '2025-12-18', 'to' => '2026-12-18']))->assertOk();
    }

    public function test_dues_report_groups_unpaid_bills_by_customer_and_hides_paid_ones(): void
    {
        [, $tenant, $branch] = $this->shop('sales-report-dues', ['M12', 'M13']);
        $service = $this->service($tenant, '100.00');
        $rahim = $this->customer($tenant, 'Synthetic Rahim', '+8801700000011');
        $karim = $this->customer($tenant, 'Synthetic Karim', '+8801700000022');

        $first = $this->sale($branch, $service, $rahim);
        $this->travelTo(Carbon::parse('2026-12-19 06:00:00', 'UTC'));
        $second = $this->sale($branch, $service, $rahim);
        $this->receive($second, '30.00');
        $paid = $this->sale($branch, $service, $karim);
        $this->receive($paid, '100.00');
        $refunded = $this->sale($branch, $service, $karim);
        $receipt = $this->receive($refunded, '100.00');
        $this->post(route('invoices.refund.post', [$refunded, $receipt]), ['amount' => '10.00', 'idempotency_key' => Str::uuid()->toString()])->assertSessionHasNoErrors();
        $walkIn = $this->sale($branch, $service);
        $this->receive($walkIn, '95.00');

        $this->get(route('reports.dues'))->assertInertia(fn (AssertableInertia $page) => $page->component('DuesReport')
            ->where('total', '185.00')->where('invoices', 4)->where('customers', 3)->where('shown', 3)
            ->where('rows.0.id', $rahim)->where('rows.0.name', 'Synthetic Rahim')->where('rows.0.due', '170.00')->where('rows.0.oldest', '2026-12-18')
            ->where('rows.0.phone', '+8801700000011')->where('rows.0.url', route('customers.edit', $rahim))
            ->has('rows.0.invoices', 2)->where('rows.0.invoices.0.id', $first)->where('rows.0.invoices.0.due', '100.00')
            ->where('rows.0.invoices.1.id', $second)->where('rows.0.invoices.1.total', '100.00')->where('rows.0.invoices.1.due', '70.00')
            ->where('rows.0.invoices.1.url', route('invoices.show', $second))
            ->where('rows.1.id', $karim)->where('rows.1.due', '10.00')->has('rows.1.invoices', 1)->where('rows.1.invoices.0.id', $refunded)
            ->where('rows.2.id', null)->where('rows.2.name', null)->where('rows.2.phone', null)->where('rows.2.url', null)->where('rows.2.due', '5.00'));
    }

    public function test_dues_report_hides_phone_numbers_from_people_who_cannot_open_customers(): void
    {
        [, $tenant, $branch] = $this->shop('sales-report-contact');
        $customer = $this->customer($tenant, 'Synthetic Salma', '+8801700000033');
        $this->sale($branch, $this->service($tenant, '10.00'), $customer);

        $this->get(route('reports.dues'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('rows.0.name', 'Synthetic Salma')->where('rows.0.phone', null)->where('rows.0.url', null)->where('rows.0.due', '10.00'));
    }

    public function test_dues_report_truncates_after_the_limit_but_totals_everyone(): void
    {
        [, $tenant, $branch] = $this->shop('sales-report-limit');
        $service = $this->service($tenant, '10.00');
        for ($index = 1; $index <= SalesReports::DUES_LIMIT + 1; $index++) {
            $this->sale($branch, $service, $this->customer($tenant, 'Synthetic customer '.$index, null));
        }

        $total = (string) number_format((SalesReports::DUES_LIMIT + 1) * 10, 2, '.', '');
        $this->get(route('reports.dues'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('customers', SalesReports::DUES_LIMIT + 1)->where('shown', SalesReports::DUES_LIMIT)->has('rows', SalesReports::DUES_LIMIT)
            ->where('invoices', SalesReports::DUES_LIMIT + 1)->where('total', $total)
            ->where('page', 1)->where('prevUrl', null)->where('nextUrl', route('reports.dues', ['page' => 2])));

        // The last page holds the rest; a page number past the end shows the last page.
        foreach (['2', '99'] as $number) {
            $this->get(route('reports.dues', ['page' => $number]))->assertInertia(fn (AssertableInertia $page) => $page
                ->where('page', 2)->where('shown', 1)->has('rows', 1)->where('total', $total)
                ->where('prevUrl', route('reports.dues', ['page' => 1]))->where('nextUrl', null));
        }
        $this->get(route('reports.dues', ['page' => 'abc']))->assertInertia(fn (AssertableInertia $page) => $page->where('page', 1));
    }

    public function test_dues_report_writes_out_only_so_many_bills_under_one_name_but_totals_them_all(): void
    {
        [, $tenant, $branch] = $this->shop('sales-report-bills');
        $service = $this->service($tenant, '10.00');
        for ($index = 1; $index <= SalesReports::DUES_BILLS + 2; $index++) {
            $this->sale($branch, $service);
        }

        $total = (string) number_format((SalesReports::DUES_BILLS + 2) * 10, 2, '.', '');
        $this->get(route('reports.dues'))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('rows', 1)->has('rows.0.invoices', SalesReports::DUES_BILLS)->where('rows.0.moreBills', 2)
            ->where('rows.0.due', $total)->where('invoices', SalesReports::DUES_BILLS + 2));
    }

    public function test_sales_report_splits_sales_by_service_and_takes_voided_bills_off(): void
    {
        [, $tenant, $branch] = $this->shop('sales-report-services');
        $copy = $this->service($tenant, '10.00');
        $photo = $this->service($tenant, '40.00', 'PHOTO');
        DB::table('services')->where('id', $photo)->update(['name_bn' => 'ছবি', 'name_en' => 'Photo']);
        $this->sale($branch, $copy);
        $this->sale($branch, $copy);
        $this->sale($branch, $photo);
        $wrong = $this->sale($branch, $photo);
        $this->post(route('invoices.void.post', $wrong), ['reason' => 'Wrong bill'])->assertSessionHasNoErrors();

        $this->get(route('reports.sales'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('totals.sales', '60.00')
            ->where('services', [
                ['name_bn' => 'ছবি', 'name_en' => 'Photo', 'quantity' => '1.000', 'sales' => '40.00'],
                ['name_bn' => 'কপি', 'name_en' => null, 'quantity' => '2.000', 'sales' => '20.00'],
            ]));

        // The next day only the cancellation shows, as a negative amount for that service.
        $old = $this->sale($branch, $photo);
        $this->travelTo(Carbon::parse('2026-12-19 06:00:00', 'UTC'));
        $this->post(route('invoices.void.post', $old), ['reason' => 'Wrong bill'])->assertSessionHasNoErrors();
        $this->get(route('reports.sales'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('totals.sales', '-40.00')->where('services', [['name_bn' => 'ছবি', 'name_en' => 'Photo', 'quantity' => '-1.000', 'sales' => '-40.00']]));
    }

    public function test_reports_do_not_run_a_query_for_each_bill(): void
    {
        [, $tenant, $branch] = $this->shop('sales-report-queries');
        $service = $this->service($tenant, '10.00');
        $this->sale($branch, $service, $this->customer($tenant, 'Synthetic one', null));
        $count = fn (string $route): int => (function () use ($route): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->get(route($route))->assertOk();
            DB::disableQueryLog();

            return count(DB::getQueryLog());
        })();
        $small = ['sales' => $count('reports.sales'), 'dues' => $count('reports.dues')];

        for ($index = 0; $index < 5; $index++) {
            $invoice = $this->sale($branch, $service, $this->customer($tenant, 'Synthetic more '.$index, null));
            $this->receive($invoice, '4.00');
        }

        $this->assertSame($small, ['sales' => $count('reports.sales'), 'dues' => $count('reports.dues')]);
    }

    public function test_reports_stay_inside_the_selected_branch_and_shop_and_need_a_sales_role(): void
    {
        $this->get(route('reports.sales'))->assertRedirect(route('login'));
        $this->get(route('reports.dues'))->assertRedirect(route('login'));
        [$owner, $tenant, $branch] = $this->shop('sales-report-scope');
        $this->sale($branch, $this->service($tenant, '22.00'));
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shopMenu.urls.salesReport', route('reports.sales'))->where('shopMenu.urls.duesReport', route('reports.dues')));

        $otherBranch = DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $otherBranch])->get(route('reports.sales'))->assertInertia(fn (AssertableInertia $page) => $page->where('totals.invoices', 0));
        $this->get(route('reports.dues'))->assertInertia(fn (AssertableInertia $page) => $page->where('invoices', 0)->has('rows', 0));
        $this->shop('sales-report-other-shop');
        $this->get(route('reports.sales'))->assertInertia(fn (AssertableInertia $page) => $page->where('totals.invoices', 0));
        $this->get(route('reports.dues'))->assertInertia(fn (AssertableInertia $page) => $page->where('total', '0.00'));

        foreach (['cashier', 'accountant'] as $role) {
            $staff = $this->staff($tenant, $branch, $role);
            $this->actingAs($staff)->withSession(['workspace_branch' => $branch])->get(route('reports.sales'))->assertOk();
            $this->get(route('reports.dues'))->assertOk()->assertInertia(fn (AssertableInertia $page) => $page->where('invoices', 1)->where('rows.0.phone', null));
        }
        $operator = $this->staff($tenant, $branch, 'operator');
        $this->actingAs($operator)->withSession(['workspace_branch' => $branch])->get(route('reports.sales'))->assertForbidden();
        $this->get(route('reports.dues'))->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.salesReport', null)->where('shopMenu.urls.duesReport', null));

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => []])]);
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->get(route('reports.sales'))->assertForbidden();
        $this->get(route('reports.dues'))->assertForbidden();
    }

    /**
     * @param  list<string>  $modules
     * @return array{User, int, int}
     */
    private function shop(string $slug, array $modules = ['M13']): array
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
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(30),
            'terms_snapshot' => json_encode(['modules' => $modules]), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $branch]);

        return [$owner, $tenant, $branch];
    }

    private function staff(int $tenant, int $branch, string $role): User
    {
        $user = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $user->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);

        return $user;
    }

    private function service(int $tenant, string $price, string $code = 'COPY'): int
    {
        $category = DB::table('service_categories')->where('tenant_id', $tenant)->value('id') ?? DB::table('service_categories')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'PRINT', 'name_bn' => 'প্রিন্ট', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);

        return DB::table('services')->insertGetId([
            'tenant_id' => $tenant, 'category_id' => $category, 'code' => $code, 'name_bn' => 'কপি',
            'unit' => 'page', 'base_price' => $price, 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function customer(int $tenant, string $name, ?string $phone): int
    {
        return DB::table('customers')->insertGetId(['tenant_id' => $tenant, 'name' => $name, 'phone' => $phone, 'created_at' => now(), 'updated_at' => now()]);
    }

    private function sale(int $branch, int $service, ?int $customer = null): int
    {
        $key = Str::uuid()->toString();
        $price = DB::table('services')->where('id', $service)->value('base_price');
        $this->post(route('invoices.counter.post'), [
            'branch_id' => $branch, 'submission' => $key, 'customer_id' => $customer,
            'items' => [['service_id' => $service, 'quantity' => '1', 'quoted_price' => $price, 'quoted_unit' => 'page']],
        ])->assertSessionHasNoErrors();

        return DB::table('invoices')->where('counter_key', $key)->value('id');
    }

    private function receive(int $invoice, string $amount, string $method = 'cash', ?string $reference = null): int
    {
        $key = Str::uuid()->toString();
        $this->post(route('invoices.receive', $invoice), [
            'amount' => $amount, 'method' => $method, 'idempotency_key' => $key, ...($reference === null ? [] : ['reference' => $reference]),
        ])->assertSessionHasNoErrors();

        return DB::table('payments')->where('idempotency_key', $key)->value('id');
    }
}
