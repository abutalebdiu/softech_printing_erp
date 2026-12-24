<?php

namespace Tests\Feature;

use App\ListQuery;
use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class ListSearchTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->travelTo(Carbon::parse('2026-12-20 06:00:00', 'UTC'));
    }

    public function test_the_search_words_are_cleaned_and_cut_and_sorts_come_only_from_the_allowed_list(): void
    {
        $term = fn (mixed $value): string => ListQuery::term(Request::create('/x', 'GET', ['q' => $value]));
        $this->assertSame('rahim uddin', $term("  rahim \n\t uddin  "));
        $this->assertSame('', $term(['array']));
        $this->assertSame('', ListQuery::term(Request::create('/x')));
        $this->assertSame(60, mb_strlen($term(str_repeat('আ', 200))));
        $this->assertSame('', $term("\x00\x1f\x7f"));

        $sort = fn (array $query): array => ListQuery::sort(Request::create('/x', 'GET', $query), ['created' => 'desc', 'due' => 'asc'], 'created');
        $this->assertSame(['sort' => 'created', 'dir' => 'desc'], $sort([]));
        $this->assertSame(['sort' => 'due', 'dir' => 'asc'], $sort(['sort' => 'due']));
        $this->assertSame(['sort' => 'due', 'dir' => 'desc'], $sort(['sort' => 'due', 'dir' => 'desc']));
        $this->assertSame(['sort' => 'created', 'dir' => 'desc'], $sort(['sort' => 'password; DROP TABLE users', 'dir' => 'sideways']));
    }

    public function test_jobs_are_found_by_number_or_customer_name_with_a_count_and_overdue_flag(): void
    {
        [, $tenant, $branch] = $this->shop('list-jobs');
        $rahim = $this->customer($tenant, 'Synthetic Rahim Uddin');
        $salma = $this->customer($tenant, 'Synthetic Salma 50%_off');
        $this->job($tenant, $branch, 'JOB-1001', $rahim, 'received', '2026-12-19 06:00:00');
        $this->job($tenant, $branch, 'JOB-1002', $salma, 'processing', '2026-12-25 06:00:00');
        $this->job($tenant, $branch, 'JOB-1003', null, 'delivered', '2026-12-01 06:00:00');
        $this->job($tenant, $branch, 'JOB-1004', $rahim, 'ready', null);
        $numbers = fn (AssertableInertia $page, array $expected) => $page->where('jobs.data', fn ($rows) => collect($rows)->pluck('number')->all() === $expected);

        $this->get(route('jobs.index'))->assertInertia(fn (AssertableInertia $page) => $page->component('JobDirectory')
            ->where('jobs.total', 4)->where('query', ['q' => '', 'sort' => 'created', 'dir' => 'desc'])
            ->where('jobs.data', fn ($rows) => collect($rows)->pluck('number')->all() === ['JOB-1004', 'JOB-1003', 'JOB-1002', 'JOB-1001']
                && collect($rows)->pluck('overdue', 'number')->all() === ['JOB-1004' => false, 'JOB-1003' => false, 'JOB-1002' => false, 'JOB-1001' => true]));

        $this->get(route('jobs.index', ['q' => 'rahim']))->assertInertia(fn (AssertableInertia $page) => $numbers($page, ['JOB-1004', 'JOB-1001'])->where('jobs.total', 2)->where('query.q', 'rahim'));
        $this->get(route('jobs.index', ['q' => '1002']))->assertInertia(fn (AssertableInertia $page) => $numbers($page, ['JOB-1002'])->where('jobs.total', 1));
        $this->get(route('jobs.index', ['q' => 'job-100']))->assertInertia(fn (AssertableInertia $page) => $page->where('jobs.total', 4));
        $this->get(route('jobs.index', ['q' => '%']))->assertInertia(fn (AssertableInertia $page) => $numbers($page, ['JOB-1002'])->where('jobs.total', 1));
        $this->get(route('jobs.index', ['q' => '_off']))->assertInertia(fn (AssertableInertia $page) => $numbers($page, ['JOB-1002']));
        $this->get(route('jobs.index', ['q' => 'nothing like this']))->assertInertia(fn (AssertableInertia $page) => $numbers($page, [])->where('jobs.total', 0));
        $this->get(route('jobs.index', ['q' => "x' OR 1=1 --"]))->assertInertia(fn (AssertableInertia $page) => $page->where('jobs.total', 0));
        $this->get(route('jobs.index', ['q' => 'rahim', 'status' => 'ready']))->assertInertia(fn (AssertableInertia $page) => $numbers($page, ['JOB-1004']));
        $this->get(route('jobs.index', ['q' => 'rahim', 'customer' => $salma]))->assertInertia(fn (AssertableInertia $page) => $page->where('jobs.total', 0));
    }

    public function test_jobs_sort_by_deadline_with_no_deadline_last_and_overdue_ignores_finished_jobs(): void
    {
        [, $tenant, $branch] = $this->shop('list-job-sort');
        $this->job($tenant, $branch, 'JOB-1001', null, 'received', '2026-12-25 06:00:00');
        $this->job($tenant, $branch, 'JOB-1002', null, 'received', null);
        $this->job($tenant, $branch, 'JOB-1003', null, 'received', '2026-12-21 06:00:00');
        $this->job($tenant, $branch, 'JOB-1004', null, 'cancelled', '2026-12-10 06:00:00');
        $order = fn (array $query, array $expected) => $this->get(route('jobs.index', $query))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('jobs.data', fn ($rows) => collect($rows)->pluck('number')->all() === $expected));

        $order(['sort' => 'due'], ['JOB-1004', 'JOB-1003', 'JOB-1001', 'JOB-1002']);
        $order(['sort' => 'due', 'dir' => 'desc'], ['JOB-1001', 'JOB-1003', 'JOB-1004', 'JOB-1002']);
        $order(['sort' => 'created', 'dir' => 'asc'], ['JOB-1001', 'JOB-1002', 'JOB-1003', 'JOB-1004']);
        $order(['sort' => 'bogus', 'dir' => 'bogus'], ['JOB-1004', 'JOB-1003', 'JOB-1002', 'JOB-1001']);
        $this->get(route('jobs.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('jobs.data', fn ($rows) => collect($rows)->pluck('overdue', 'number')->all() === ['JOB-1004' => false, 'JOB-1003' => false, 'JOB-1002' => false, 'JOB-1001' => false]));
    }

    public function test_page_links_keep_the_search_and_sort_and_stay_inside_the_shop(): void
    {
        [, $tenant, $branch] = $this->shop('list-links');
        for ($index = 1; $index <= 30; $index++) {
            $this->job($tenant, $branch, 'JOB-'.(1000 + $index), null, 'received', null);
        }
        $this->get(route('jobs.index', ['q' => 'JOB-10', 'sort' => 'due', 'dir' => 'asc']))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('jobs.total', 30)->has('jobs.data', 25)
            ->where('jobs.next_page_url', fn (string $url) => str_contains($url, 'q=JOB-10') && str_contains($url, 'sort=due') && str_contains($url, 'dir=asc') && str_contains($url, 'page=2')));

        [, $other, $otherBranch] = $this->shop('list-links-other');
        $this->job($other, $otherBranch, 'JOB-1001', null, 'received', null);
        $this->get(route('jobs.index', ['q' => 'JOB-1001']))->assertInertia(fn (AssertableInertia $page) => $page->where('jobs.total', 1)->where('jobs.data.0.id', DB::table('service_jobs')->where('tenant_id', $other)->value('id')));
    }

    public function test_invoices_are_found_by_number_or_customer_and_sorted_by_date_or_total(): void
    {
        [, $tenant, $branch] = $this->shop('list-invoices');
        $rahim = $this->customer($tenant, 'Synthetic Rahim Uddin');
        $service = $this->service($tenant);
        $small = $this->sale($branch, $service, '10.00', $rahim);
        $this->travelTo(Carbon::parse('2026-12-20 07:00:00', 'UTC'));
        $big = $this->sale($branch, $service, '300.00', null);
        $this->travelTo(Carbon::parse('2026-12-20 08:00:00', 'UTC'));
        $middle = $this->sale($branch, $service, '50.00', $rahim);
        $this->post(route('invoices.receive', $middle), ['amount' => '50.00', 'method' => 'cash', 'idempotency_key' => Str::uuid()->toString()])->assertSessionHasNoErrors();
        $ids = fn (AssertableInertia $page, array $expected) => $page->where('records.data', fn ($rows) => collect($rows)->pluck('id')->all() === $expected);

        $this->get(route('invoices.index'))->assertInertia(function (AssertableInertia $page) use ($ids, $middle, $big, $small) {
            $page->component('SalesInvoiceList')->where('records.total', 3)->where('query', ['q' => '', 'sort' => 'issued', 'dir' => 'desc']);
            $ids($page, [$middle, $big, $small]);
        });
        $this->get(route('invoices.index', ['sort' => 'issued', 'dir' => 'asc']))->assertInertia(fn (AssertableInertia $page) => $ids($page, [$small, $big, $middle]));
        $this->get(route('invoices.index', ['sort' => 'total']))->assertInertia(fn (AssertableInertia $page) => $ids($page, [$big, $middle, $small]));
        $this->get(route('invoices.index', ['sort' => 'total', 'dir' => 'asc']))->assertInertia(fn (AssertableInertia $page) => $ids($page, [$small, $middle, $big]));
        $this->get(route('invoices.index', ['q' => 'rahim']))->assertInertia(fn (AssertableInertia $page) => $ids($page, [$middle, $small])->where('records.total', 2));
        $this->get(route('invoices.index', ['q' => DB::table('invoices')->where('id', $big)->value('invoice_no')]))->assertInertia(fn (AssertableInertia $page) => $ids($page, [$big]));
        $this->get(route('invoices.index', ['q' => 'rahim', 'due' => 1]))->assertInertia(fn (AssertableInertia $page) => $ids($page, [$small])->where('records.total', 1)
            ->where('records.data.0.due', '10.00'));
        $this->get(route('invoices.index', ['q' => 'INV-', 'sort' => 'total', 'dir' => 'asc']))->assertInertia(fn (AssertableInertia $page) => $page->where('records.total', 3)
            ->where('records.data', fn ($rows) => collect($rows)->pluck('due', 'id')->all() === [$small => '10.00', $middle => '0.00', $big => '300.00']));
    }

    public function test_jobs_waiting_for_a_bill_can_be_searched_too(): void
    {
        [, $tenant, $branch] = $this->shop('list-bill-jobs');
        $service = $this->service($tenant);
        $rahim = $this->customer($tenant, 'Synthetic Rahim Uddin');
        $this->job($tenant, $branch, 'JOB-1001', $rahim, 'received', null, $service);
        $this->job($tenant, $branch, 'JOB-1002', null, 'received', null, $service);

        $this->get(route('invoices.jobs'))->assertInertia(fn (AssertableInertia $page) => $page->component('SalesInvoiceList')->where('isJobs', true)->where('records.total', 2));
        $this->get(route('invoices.jobs', ['q' => 'rahim']))->assertInertia(fn (AssertableInertia $page) => $page->where('records.total', 1)->where('records.data.0.number', 'JOB-1001')->where('query.q', 'rahim'));
        $this->get(route('invoices.jobs', ['q' => '1002']))->assertInertia(fn (AssertableInertia $page) => $page->where('records.total', 1)->where('records.data.0.number', 'JOB-1002'));
    }

    public function test_expenses_are_found_by_description_or_category_and_sorted_by_date_or_amount(): void
    {
        [, , $branch] = $this->shop('list-expenses');
        $expense = fn (string $description, string $category, string $date, string $amount) => $this->post(route('expenses.post'), [
            'branch_id' => $branch, 'idempotency_key' => Str::uuid()->toString(), 'category' => $category, 'description' => $description,
            'expense_date' => $date, 'amount' => $amount, 'method' => 'cash',
        ])->assertSessionHasNoErrors();
        $expense('Synthetic paper ream', '5100', '2026-12-18', '9.00');
        $expense('Synthetic shop rent', '5200', '2026-12-19', '120.00');
        $expense('Synthetic bus fare 100%', '5400', '2026-12-20', '45.50');
        $descriptions = fn (AssertableInertia $page, array $expected) => $page->where('records.data', fn ($rows) => collect($rows)->pluck('description')->all() === $expected);

        $this->get(route('expenses.index'))->assertInertia(fn (AssertableInertia $page) => $descriptions($page, ['Synthetic bus fare 100%', 'Synthetic shop rent', 'Synthetic paper ream'])
            ->component('ShopExpenses')->where('records.total', 3)->where('query', ['q' => '', 'sort' => 'date', 'dir' => 'desc']));
        $this->get(route('expenses.index', ['sort' => 'date', 'dir' => 'asc']))->assertInertia(fn (AssertableInertia $page) => $descriptions($page, ['Synthetic paper ream', 'Synthetic shop rent', 'Synthetic bus fare 100%']));
        $this->get(route('expenses.index', ['sort' => 'amount']))->assertInertia(fn (AssertableInertia $page) => $descriptions($page, ['Synthetic shop rent', 'Synthetic bus fare 100%', 'Synthetic paper ream']));
        $this->get(route('expenses.index', ['sort' => 'amount', 'dir' => 'asc']))->assertInertia(fn (AssertableInertia $page) => $descriptions($page, ['Synthetic paper ream', 'Synthetic bus fare 100%', 'Synthetic shop rent']));
        $this->get(route('expenses.index', ['q' => 'RENT']))->assertInertia(fn (AssertableInertia $page) => $descriptions($page, ['Synthetic shop rent'])->where('records.total', 1));
        $this->get(route('expenses.index', ['q' => 'Supplies']))->assertInertia(fn (AssertableInertia $page) => $descriptions($page, ['Synthetic paper ream']));
        $this->get(route('expenses.index', ['q' => 'যাতায়াত']))->assertInertia(fn (AssertableInertia $page) => $descriptions($page, ['Synthetic bus fare 100%']));
        $this->get(route('expenses.index', ['q' => '%']))->assertInertia(fn (AssertableInertia $page) => $descriptions($page, ['Synthetic bus fare 100%']));
        $this->get(route('expenses.index', ['q' => "x' OR 1=1 --"]))->assertInertia(fn (AssertableInertia $page) => $page->where('records.total', 0));
        $this->get(route('expenses.index', ['q' => 'synthetic', 'sort' => 'amount']))->assertInertia(fn (AssertableInertia $page) => $page->where('records.total', 3)
            ->where('query', ['q' => 'synthetic', 'sort' => 'amount', 'dir' => 'desc']));
    }

    public function test_stock_suppliers_and_purchases_can_be_searched_and_sorted(): void
    {
        [, $tenant, $branch] = $this->shop('list-inventory');
        $product = function (string $sku, string $nameBn, string $nameEn) use ($tenant, $branch): int {
            $this->post(route('inventory.products.store'), [
                'branch_id' => $branch, 'sku' => $sku, 'name_bn' => $nameBn, 'name_en' => $nameEn, 'unit' => 'ream', 'reorder_qty' => '0', 'active' => true,
            ])->assertSessionHasNoErrors();

            return DB::table('products')->where('tenant_id', $tenant)->where('sku', $sku)->value('id');
        };
        $supplier = function (string $name, string $phone) use ($tenant, $branch): int {
            $this->post(route('inventory.suppliers.store'), ['branch_id' => $branch, 'name' => $name, 'phone' => $phone])->assertSessionHasNoErrors();

            return DB::table('suppliers')->where('tenant_id', $tenant)->where('name', $name)->value('id');
        };
        $receive = fn (int $supplier, int $product, string $date, string $quantity, string $cost) => $this->post(route('inventory.purchases.receive'), [
            'branch_id' => $branch, 'supplier_id' => $supplier, 'received_on' => $date, 'receiving_key' => Str::uuid()->toString(),
            'items' => [['product_id' => $product, 'quantity' => $quantity, 'unit_cost' => $cost, 'unit' => 'ream']],
        ])->assertSessionHasNoErrors();
        $paper = $product('PAP-01', 'কাগজ', 'Paper');
        $ink = $product('INK-01', 'কালি', 'Ink');
        $glue = $product('GLU-01', 'আঠা', 'Glue 100% pure');
        $alpha = $supplier('Synthetic Alpha Traders', '01700000001');
        $zeta = $supplier('Synthetic Zeta Paper House', '01700000002');
        $receive($alpha, $paper, '2026-12-18', '5', '10.00');
        $receive($zeta, $ink, '2026-12-19', '1', '200.00');
        $receive($alpha, $glue, '2026-12-20', '3', '9.00');
        $column = fn (AssertableInertia $page, string $key, array $expected) => $page->where('records.data', fn ($rows) => collect($rows)->pluck($key)->all() === $expected);

        $this->get(route('inventory.stock'))->assertInertia(fn (AssertableInertia $page) => $column($page, 'sku', ['GLU-01', 'INK-01', 'PAP-01'])
            ->where('records.total', 3)->where('query', ['q' => '', 'sort' => 'sku', 'dir' => 'asc']));
        $this->get(route('inventory.stock', ['sort' => 'sku', 'dir' => 'desc']))->assertInertia(fn (AssertableInertia $page) => $column($page, 'sku', ['PAP-01', 'INK-01', 'GLU-01']));
        $this->get(route('inventory.stock', ['sort' => 'onhand']))->assertInertia(fn (AssertableInertia $page) => $column($page, 'sku', ['INK-01', 'GLU-01', 'PAP-01']));
        $this->get(route('inventory.stock', ['sort' => 'onhand', 'dir' => 'desc']))->assertInertia(fn (AssertableInertia $page) => $column($page, 'sku', ['PAP-01', 'GLU-01', 'INK-01']));
        $this->get(route('inventory.stock', ['q' => 'pap']))->assertInertia(fn (AssertableInertia $page) => $column($page, 'id', [$paper])->where('records.total', 1));
        $this->get(route('inventory.stock', ['q' => 'কালি']))->assertInertia(fn (AssertableInertia $page) => $column($page, 'id', [$ink]));
        $this->get(route('inventory.stock', ['q' => '%']))->assertInertia(fn (AssertableInertia $page) => $column($page, 'id', [$glue]));
        $this->get(route('inventory.stock', ['q' => "x' OR 1=1 --"]))->assertInertia(fn (AssertableInertia $page) => $page->where('records.total', 0));

        $this->get(route('inventory.suppliers.index'))->assertInertia(fn (AssertableInertia $page) => $column($page, 'id', [$alpha, $zeta])->where('records.total', 2)
            ->where('query', ['q' => '', 'sort' => 'name', 'dir' => 'asc']));
        $this->get(route('inventory.suppliers.index', ['sort' => 'name', 'dir' => 'desc']))->assertInertia(fn (AssertableInertia $page) => $column($page, 'id', [$zeta, $alpha]));
        $this->get(route('inventory.suppliers.index', ['q' => 'zeta']))->assertInertia(fn (AssertableInertia $page) => $column($page, 'id', [$zeta]));
        $this->get(route('inventory.suppliers.index', ['q' => '700000001']))->assertInertia(fn (AssertableInertia $page) => $column($page, 'id', [$alpha]));
        $this->get(route('inventory.suppliers.index', ['q' => 'sort=name']))->assertInertia(fn (AssertableInertia $page) => $page->where('records.total', 0));

        $numbers = DB::table('purchases')->orderBy('id')->pluck('purchase_no', 'id');
        $ids = $numbers->keys()->all();
        $this->get(route('inventory.purchases.index'))->assertInertia(fn (AssertableInertia $page) => $column($page, 'id', [$ids[2], $ids[1], $ids[0]])->where('records.total', 3)
            ->where('query', ['q' => '', 'sort' => 'date', 'dir' => 'desc']));
        $this->get(route('inventory.purchases.index', ['sort' => 'date', 'dir' => 'asc']))->assertInertia(fn (AssertableInertia $page) => $column($page, 'id', [$ids[0], $ids[1], $ids[2]]));
        $this->get(route('inventory.purchases.index', ['sort' => 'total']))->assertInertia(fn (AssertableInertia $page) => $column($page, 'id', [$ids[1], $ids[0], $ids[2]]));
        $this->get(route('inventory.purchases.index', ['sort' => 'total', 'dir' => 'asc']))->assertInertia(fn (AssertableInertia $page) => $column($page, 'id', [$ids[2], $ids[0], $ids[1]]));
        $this->get(route('inventory.purchases.index', ['q' => 'alpha']))->assertInertia(fn (AssertableInertia $page) => $column($page, 'id', [$ids[2], $ids[0]])->where('records.total', 2));
        $this->get(route('inventory.purchases.index', ['q' => $numbers[$ids[1]]]))->assertInertia(fn (AssertableInertia $page) => $column($page, 'id', [$ids[1]]));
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
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(30),
            'terms_snapshot' => json_encode(['modules' => ['M12', 'M13']]), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $branch]);

        return [$owner, $tenant, $branch];
    }

    private function customer(int $tenant, string $name): int
    {
        return DB::table('customers')->insertGetId(['tenant_id' => $tenant, 'name' => $name, 'created_at' => now(), 'updated_at' => now()]);
    }

    private function service(int $tenant): int
    {
        $category = DB::table('service_categories')->where('tenant_id', $tenant)->value('id') ?? DB::table('service_categories')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'PRINT', 'name_bn' => 'প্রিন্ট', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);

        return DB::table('services')->where('tenant_id', $tenant)->value('id') ?? DB::table('services')->insertGetId([
            'tenant_id' => $tenant, 'category_id' => $category, 'code' => 'COPY', 'name_bn' => 'কপি', 'unit' => 'page', 'base_price' => '10.00',
            'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function job(int $tenant, int $branch, string $number, ?int $customer, string $status, ?string $due, ?int $service = null): int
    {
        $id = DB::table('service_jobs')->insertGetId([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'customer_id' => $customer, 'job_no' => $number, 'public_ref' => hash('sha256', $tenant.$number),
            'source' => 'counter', 'status' => $status, 'priority' => 'normal', 'due_at' => $due, 'created_at' => now(), 'updated_at' => now(),
        ]);
        if ($service !== null) {
            DB::table('job_items')->insert([
                'tenant_id' => $tenant, 'service_job_id' => $id, 'service_id' => $service, 'description_snapshot' => 'কপি', 'quantity' => '1.000',
                'unit_price' => '10.00', 'tax_rate' => '0.000', 'discount' => '0.00', 'options' => json_encode(['unit' => 'page']), 'created_at' => now(), 'updated_at' => now(),
            ]);
        }

        return $id;
    }

    private function sale(int $branch, int $service, string $price, ?int $customer): int
    {
        $key = Str::uuid()->toString();
        DB::table('services')->where('id', $service)->update(['base_price' => $price]);
        $this->post(route('invoices.counter.post'), [
            'branch_id' => $branch, 'submission' => $key, 'customer_id' => $customer,
            'items' => [['service_id' => $service, 'quantity' => '1', 'quoted_price' => $price, 'quoted_unit' => 'page']],
        ])->assertSessionHasNoErrors();

        return DB::table('invoices')->where('counter_key', $key)->value('id');
    }
}
