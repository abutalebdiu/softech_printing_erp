<?php

namespace Tests\Feature;

use App\InvoicePayments;
use App\Models\User;
use App\ShopExpenses;
use App\TenantRoles;
use App\Xlsx;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\Support\XlsxReader;
use Tests\TestCase;

/** The Excel downloads of the shop's reports: who may take them, what they hold and what they leave out. */
class ReportWorkbookTest extends TestCase
{
    use LazilyRefreshDatabase;

    private const ROUTES = ['exports.invoices.xlsx', 'exports.dues.xlsx', 'exports.sales.xlsx', 'exports.income-expense.xlsx', 'exports.cashbook.xlsx'];

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->withoutMiddleware(ThrottleRequests::class);
        // Midday in Dhaka, so that "today" does not change in the middle of a test.
        $this->travelTo(Carbon::parse('2026-12-27 06:00:00', 'UTC'));
    }

    public function test_the_bills_and_dues_hold_the_selected_branch_with_numeric_money_and_text_that_cannot_run(): void
    {
        [$owner, $tenant, $branch] = $this->shop('xlsx-bills');
        $this->sales($tenant, $branch);

        $response = $this->get(route('exports.invoices.xlsx'))->assertOk()
            ->assertHeader('Content-Type', Xlsx::MIME)
            ->assertHeader('Content-Disposition', 'attachment; filename=invoices-2026-12-27.xlsx')
            ->assertHeader('Cache-Control', 'no-store, private');
        $name = '=HYPERLINK("http://example.test")';
        $this->assertSame(['বিল' => [
            array_values(trans('sales_exports.invoices', [], 'bn')),
            ['INV-00000001', 'datetime:46383.5', $name, '01700-000001', 'amount:57.09', 'amount:57.09', 'amount:0.00', 'চালু'],
            ['INV-00000002', 'datetime:46383.5', '', '', 'amount:57.09', 'amount:0.00', 'amount:57.09', 'চালু'],
            ['INV-00000003', 'datetime:46383.5', $name, '01700-000001', 'amount:57.09', 'amount:0.00', 'amount:0.00', 'বাতিল'],
        ]], XlsxReader::sheets($response->streamedContent()));

        $this->assertSame(['বাকি' => [
            array_values(trans('sales_exports.dues', [], 'bn')),
            ['', '', 'INV-00000002', 'datetime:46383.5', 'amount:57.09', 'amount:57.09'],
        ]], $this->workbook('exports.dues.xlsx', 'dues-2026-12-27.xlsx'));

        $audit = DB::table('audit_logs')->where('event_code', 'report.exported')->orderBy('id')->get();
        $this->assertSame([[$tenant, $owner->id, $branch], [$tenant, $owner->id, $branch]],
            $audit->map(fn (object $row): array => [(int) $row->tenant_id, (int) $row->user_id, (int) $row->subject_ref])->all());
        $this->assertEquals(['report' => 'invoices', 'format' => 'xlsx'], json_decode($audit[0]->changes, true));

        // Without the customer module there is no number to give out.
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M13']])]);
        $this->assertSame('', $this->workbook('exports.invoices.xlsx')['বিল'][1][3]);
    }

    public function test_the_sales_report_workbook_holds_the_figures_of_the_page(): void
    {
        [, $tenant, $branch] = $this->shop('xlsx-sales');
        $this->sales($tenant, $branch);

        $this->get(route('reports.sales'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('excelUrl', route('exports.sales.xlsx', ['from' => '2026-12-27', 'to' => '2026-12-27']))
            ->where('totals.sales', '114.18')->where('totals.net', '57.09')->where('totals.stillDue', '57.09'));

        $this->assertSame([
            'সারসংক্ষেপ' => [
                ['দোকান', 'পরীক্ষার দোকান'], ['শাখা', 'প্রধান শাখা'],
                ['শুরুর তারিখ', 'date:46357'], ['শেষের তারিখ', 'date:46383'], [],
                ['বিলের সংখ্যা', 'number:3'], ['মোট বিক্রি', 'amount:114.18'],
                ['বাতিল বিলের সংখ্যা', 'number:1'], ['বাতিল', 'amount:57.09'],
                ['জমা', 'amount:57.09'], ['ফেরত', 'amount:0.00'], ['নিট জমা', 'amount:57.09'],
                ['এই বিলগুলোতে এখনো বাকি', 'amount:57.09'],
            ],
            'মাধ্যম অনুযায়ী' => [
                ['টাকা নেওয়ার মাধ্যম', 'জমা', 'ফেরত', 'নিট জমা'],
                ['নগদ', 'amount:57.09', 'amount:0.00', 'amount:57.09'],
            ],
            'দিন অনুযায়ী' => [
                ['তারিখ', 'বিলের সংখ্যা', 'মোট বিক্রি', 'বাতিল', 'নিট জমা'],
                ['date:46383', 'number:3', 'amount:114.18', 'amount:57.09', 'amount:57.09'],
            ],
            'সেবা অনুযায়ী' => [
                ['সেবা', 'পরিমাণ', 'মোট বিক্রি'],
                ['প্রিন্ট কপি', 'number:2.500', 'amount:114.18'],
            ],
        ], $this->workbook('exports.sales.xlsx', 'sales-2026-12-01-to-2026-12-27.xlsx', ['from' => '2026-12-01', 'to' => '2026-12-27']));
    }

    public function test_the_income_and_expense_workbook_keeps_received_goods_apart_from_the_expenses(): void
    {
        [$owner, $tenant, $branch] = $this->shop('xlsx-income');
        $this->sales($tenant, $branch);
        $this->expense($branch, '10.20');
        $supplier = DB::table('suppliers')->insertGetId(['tenant_id' => $tenant, 'name' => 'Synthetic supplier', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('purchases')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'supplier_id' => $supplier, 'purchase_no' => 'PUR-00000001',
            'supplier_name_snapshot' => 'Synthetic supplier', 'state' => 'received', 'purchased_at' => now(),
            'receiving_key' => Str::uuid()->toString(), 'total' => '4500.30',
        ]);
        $account = fn (string $code): string => DB::table('accounts')->where('tenant_id', $tenant)->where('code', $code)->value('name_bn');

        $this->assertSame([
            'সারসংক্ষেপ' => [
                ['দোকান', 'পরীক্ষার দোকান'], ['শাখা', 'প্রধান শাখা'],
                ['শুরুর তারিখ', 'date:46357'], ['শেষের তারিখ', 'date:46383'], [],
                ['আয়', 'amount:114.18'], ['ব্যয়', 'amount:10.20'], ['আয় থেকে ব্যয় বাদে', 'amount:103.98'], [],
                ['গ্রহণ করা ক্রয় (ব্যয়ে ধরা নেই)', 'amount:4500.30'],
            ],
            'আয়ের খাত' => [['খাত', 'টাকার পরিমাণ'], [$account('4000'), 'amount:114.18']],
            'ব্যয়ের খাত' => [['খাত', 'টাকার পরিমাণ'], [$account('5100'), 'amount:10.20']],
        ], $this->workbook('exports.income-expense.xlsx', 'income-expense-2026-12-01-to-2026-12-27.xlsx'));

        $owner->forceFill(['locale' => 'en'])->save();
        $this->assertSame(['Summary', 'Income by account', 'Expenses by account'], array_keys($this->workbook('exports.income-expense.xlsx')));
    }

    public function test_the_cashbook_workbook_holds_every_entry_of_the_day_not_only_one_page(): void
    {
        [, $tenant, $branch] = $this->shop('xlsx-cash');
        $this->sales($tenant, $branch);
        for ($number = 0; $number < 26; $number++) {
            $this->expense($branch, '0.10', 'চা '.$number);
        }

        $this->get(route('cashbook.index'))->assertInertia(fn (AssertableInertia $page) => $page->has('entries.data', 25)
            ->where('excelUrl', route('exports.cashbook.xlsx', ['date' => '2026-12-27']))->where('totals.closing', '54.49'));

        $sheets = $this->workbook('exports.cashbook.xlsx', 'cashbook-2026-12-27.xlsx', ['date' => '2026-12-27']);
        $this->assertSame([
            ['দোকান', 'পরীক্ষার দোকান'], ['শাখা', 'প্রধান শাখা'], ['তারিখ', 'date:46383'], [],
            ['দিনের শুরুর হিসাব', 'amount:0.00'], ['নগদ জমা', 'amount:57.09'], ['নগদ খরচ', 'amount:2.60'], ['দিনের শেষের হিসাব', 'amount:54.49'],
        ], $sheets['সারসংক্ষেপ']);
        $entries = $sheets['নগদ লেনদেন'];
        $this->assertCount(28, $entries);
        $this->assertSame(['নম্বর', 'ধরন', 'বিবরণ', 'টাকার পরিমাণ'], $entries[0]);
        // These numbers come from row ids, which on MySQL do not start again for each test.
        $expense = ShopExpenses::number((int) DB::table('expenses')->where('branch_id', $branch)->max('id'));
        $receipt = InvoicePayments::number((int) DB::table('payments')->where('branch_id', $branch)->value('id'));
        $this->assertSame([$expense, 'খরচ', 'চা 25', 'amount:-0.10'], $entries[1]);
        $this->assertSame([$receipt, 'জমা', '', 'amount:57.09'], $entries[27]);

        // The next day opens with what this one closed with.
        $this->travelTo(Carbon::parse('2026-12-28 06:00:00', 'UTC'));
        $next = $this->workbook('exports.cashbook.xlsx');
        $this->assertSame(['দিনের শুরুর হিসাব', 'amount:54.49'], $next['সারসংক্ষেপ'][4]);
        $this->assertCount(1, $next['নগদ লেনদেন']);
    }

    public function test_only_those_who_look_after_the_money_download_and_only_their_own_branch(): void
    {
        foreach (self::ROUTES as $route) {
            $this->get(route($route))->assertRedirect(route('login'));
        }
        [, $tenant, $branch] = $this->shop('xlsx-scope');
        $this->sales($tenant, $branch);
        $other = DB::table('branches')->where('tenant_id', $tenant)->where('id', '!=', $branch)->value('id');
        $cashier = $this->member($tenant, $branch, 'cashier');
        $operator = $this->member($tenant, $branch, 'operator');
        $elsewhere = $this->member($tenant, $other, 'manager');
        $accountant = $this->member($tenant, $branch, 'accountant');

        foreach ([$cashier, $operator] as $person) {
            $this->actingAs($person)->withSession(['workspace_branch' => $branch]);
            foreach (self::ROUTES as $route) {
                $this->get(route($route))->assertForbidden();
            }
        }
        $this->actingAs($cashier)->withSession(['workspace_branch' => $branch]);
        foreach (['invoices.index', 'reports.sales', 'reports.dues', 'cashbook.index'] as $page) {
            $this->get(route($page))->assertOk()->assertInertia(fn (AssertableInertia $inertia) => $inertia->where('excelUrl', null));
        }
        $this->assertSame(0, DB::table('audit_logs')->where('event_code', 'report.exported')->count());

        $this->actingAs($accountant)->withSession(['workspace_branch' => $branch]);
        $this->assertCount(4, $this->workbook('exports.invoices.xlsx')['বিল']);
        $this->get(route('reports.dues'))->assertInertia(fn (AssertableInertia $page) => $page->where('excelUrl', route('exports.dues.xlsx')));
        $this->get(route('invoices.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('excelUrl', route('exports.invoices.xlsx')));

        // Asking for a branch one does not belong to is refused, and one's own branch gives only its own records.
        $this->actingAs($elsewhere)->withSession(['workspace_branch' => $branch]);
        foreach (self::ROUTES as $route) {
            $this->get(route($route))->assertNotFound();
        }
        $this->withSession(['workspace_branch' => $other]);
        $bills = $this->workbook('exports.invoices.xlsx')['বিল'];
        $this->assertCount(2, $bills);
        $this->assertSame('INV-00000004', $bills[1][0]);
        $this->assertSame(['মোট বিক্রি', 'amount:57.09'], $this->workbook('exports.sales.xlsx')['সারসংক্ষেপ'][6]);
        $this->assertSame(['আয়', 'amount:57.09'], $this->workbook('exports.income-expense.xlsx')['সারসংক্ষেপ'][5]);
        $this->assertCount(1, $this->workbook('exports.cashbook.xlsx')['নগদ লেনদেন']);

        // Another shop's owner sees an empty shop.
        $this->shop('xlsx-stranger');
        $this->assertNothingRecorded();
    }

    public function test_an_expired_shop_downloads_only_the_reports_it_may_still_read(): void
    {
        [$owner, $tenant, $branch] = $this->shop('xlsx-lapsed');
        $this->sales($tenant, $branch);
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['starts_at' => now()->subDays(31), 'ends_at' => now()->subDay()]);

        $this->assertSame('01700-000001', $this->workbook('exports.invoices.xlsx')['বিল'][1][3]);
        $this->assertCount(2, $this->workbook('exports.dues.xlsx')['বাকি']);
        $this->assertSame(['বিলের সংখ্যা', 'number:3'], $this->workbook('exports.sales.xlsx')['সারসংক্ষেপ'][5]);
        $this->get(route('reports.dues'))->assertInertia(fn (AssertableInertia $page) => $page->where('excelUrl', route('exports.dues.xlsx')));
        $this->get(route('exports.income-expense.xlsx'))->assertForbidden();
        $this->get(route('exports.cashbook.xlsx'))->assertForbidden();

        // A plan that never had billing opens none of them.
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M12']])]);
        $this->actingAs($owner);
        foreach (self::ROUTES as $route) {
            $this->get(route($route))->assertForbidden();
        }
    }

    public function test_a_wrong_date_goes_back_to_the_report_with_the_reason_and_records_nothing(): void
    {
        $this->shop('xlsx-dates');

        $this->get(route('exports.sales.xlsx', ['from' => '2025-01-01', 'to' => '2026-12-27']))
            ->assertRedirect(route('reports.sales'))->assertSessionHasErrors('to');
        $this->get(route('exports.sales.xlsx', ['from' => ['x']]))->assertRedirect(route('reports.sales'))->assertSessionHasErrors('from');
        $this->get(route('exports.income-expense.xlsx', ['from' => '2026-12-27', 'to' => '2026-12-26']))
            ->assertRedirect(route('reports.income-expense'))->assertSessionHasErrors(['to' => __('income_expense.date_order')]);
        $this->get(route('exports.cashbook.xlsx', ['date' => '2026-12-28']))
            ->assertRedirect(route('cashbook.index'))->assertSessionHasErrors('date');
        $this->assertSame(0, DB::table('audit_logs')->where('event_code', 'report.exported')->count());
    }

    /** No bill, due, sale, income or cash entry of the first shop's first branch shows in any download. */
    private function assertNothingRecorded(): void
    {
        $this->assertCount(1, $this->workbook('exports.invoices.xlsx')['বিল']);
        $this->assertCount(1, $this->workbook('exports.dues.xlsx')['বাকি']);
        $this->assertSame(['মোট বিক্রি', 'amount:0.00'], $this->workbook('exports.sales.xlsx')['সারসংক্ষেপ'][6]);
        $this->assertSame(['আয়', 'amount:0.00'], $this->workbook('exports.income-expense.xlsx')['সারসংক্ষেপ'][5]);
        $this->assertCount(1, $this->workbook('exports.cashbook.xlsx')['নগদ লেনদেন']);
    }

    /**
     * @param  array<string, string>  $query
     * @return array<string, list<list<string>>>
     */
    private function workbook(string $route, ?string $filename = null, array $query = []): array
    {
        $response = $this->get(route($route, $query))->assertOk()->assertHeader('Content-Type', Xlsx::MIME);
        if ($filename !== null) {
            $response->assertHeader('Content-Disposition', 'attachment; filename='.$filename);
        }

        return XlsxReader::sheets($response->streamedContent());
    }

    /**
     * A paid bill and a voided one for a customer whose name looks like a formula, an unpaid counter bill, and a bill of
     * another branch that no download of this one may show.
     */
    private function sales(int $tenant, int $branch): void
    {
        $customer = DB::table('customers')->insertGetId([
            'tenant_id' => $tenant, 'name' => '=HYPERLINK("http://example.test")', 'phone' => '+8801700000001', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $paid = $this->issueInvoice($this->createJob($tenant, $branch, $customer));
        $this->post(route('invoices.receive', $paid), [
            'amount' => '57.09', 'method' => 'cash', 'reference' => null, 'idempotency_key' => Str::uuid()->toString(),
        ])->assertSessionHasNoErrors();
        $this->issueInvoice($this->createJob($tenant, $branch));
        $wrong = $this->issueInvoice($this->createJob($tenant, $branch, $customer));
        $this->post(route('invoices.void.post', $wrong), ['reason' => 'Wrong price'])->assertSessionHasNoErrors();

        $other = DB::table('branches')->where('tenant_id', $tenant)->where('id', '!=', $branch)->value('id') ?? $this->branch($tenant);
        $this->issueInvoice($this->createJob($tenant, $other));
        $this->withSession(['workspace_branch' => $branch]);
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
        $this->withSession(['workspace_branch' => $branch]);

        return [$owner, $tenant, $branch];
    }

    private function branch(int $tenant): int
    {
        return DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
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

    private function createJob(int $tenant, int $branch, ?int $customer = null): int
    {
        $service = DB::table('services')->where('tenant_id', $tenant)->value('id');
        if ($service === null) {
            $category = DB::table('service_categories')->insertGetId([
                'tenant_id' => $tenant, 'code' => 'PRINT', 'name_bn' => 'প্রিন্ট', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
            ]);
            $service = DB::table('services')->insertGetId([
                'tenant_id' => $tenant, 'category_id' => $category, 'code' => 'COPY', 'name_bn' => 'প্রিন্ট কপি', 'name_en' => 'Printing',
                'unit' => 'hour', 'base_price' => '45.67', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        $this->withSession(['workspace_branch' => $branch])->post(route('jobs.store'), [
            'branch_id' => $branch, 'submission' => Str::uuid()->toString(), 'priority' => 'normal', 'customer_id' => $customer,
            'items' => [['service_id' => $service, 'quantity' => '1.25', 'quoted_price' => '45.67']],
        ])->assertSessionHasNoErrors()->assertRedirect();

        return DB::table('service_jobs')->where('tenant_id', $tenant)->max('id');
    }

    private function issueInvoice(int $job): int
    {
        $this->post(route('invoices.post', $job))->assertSessionHasNoErrors()->assertRedirect();

        return DB::table('invoices')->where('service_job_id', $job)->where('state', 'posted')->value('id');
    }

    private function expense(int $branch, string $amount, string $description = 'Synthetic supplies'): void
    {
        $this->post(route('expenses.post'), [
            'branch_id' => $branch, 'idempotency_key' => Str::uuid()->toString(), 'category' => '5100',
            'description' => $description, 'expense_date' => '2026-12-27', 'amount' => $amount, 'method' => 'cash',
        ])->assertSessionHasNoErrors();
    }
}
