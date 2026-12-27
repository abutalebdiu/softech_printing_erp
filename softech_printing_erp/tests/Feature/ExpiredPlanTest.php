<?php

namespace Tests\Feature;

use App\Models\User;
use App\SalesExports;
use App\SubscriptionAccess;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

/**
 * A shop whose plan has run out keeps what it recorded: it reads its bills, dues and sales report and downloads them,
 * and it can record nothing new.
 */
class ExpiredPlanTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        // Midday in Dhaka, so that "today" does not change in the middle of a test.
        $this->travelTo(Carbon::parse('2026-12-27 06:00:00', 'UTC'));
    }

    public function test_the_last_term_is_known_only_once_no_term_is_running(): void
    {
        [, $tenant] = $this->shop('lapsed-shop');
        $this->assertNull(SubscriptionAccess::lapsed($tenant));

        $this->expire($tenant);
        $this->assertSame(['M12', 'M13'], SubscriptionAccess::terms(SubscriptionAccess::lapsed($tenant))['modules']);

        // A payment that was never confirmed is not a term the shop had.
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['state' => 'canceled']);
        $this->assertNull(SubscriptionAccess::lapsed($tenant));

        // A trial that has ended counts.
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['state' => 'trial', 'trial_ends_at' => now()->subDay()]);
        $this->assertNotNull(SubscriptionAccess::lapsed($tenant));
    }

    public function test_an_expired_shop_reads_its_bills_dues_and_report_but_offers_no_new_work(): void
    {
        [, $tenant, $branch] = $this->shop('read-shop');
        $customer = $this->customer($tenant, 'Synthetic Customer', '+8801700000001');
        $invoice = $this->issueInvoice($this->createJob($tenant, $branch, $customer));
        $this->post(route('invoices.receive', $invoice), $this->payment('10.00'))->assertSessionHasNoErrors();
        $this->expire($tenant);

        $this->get(route('invoices.index'))->assertOk()->assertInertia(fn (AssertableInertia $page) => $page->component('SalesInvoiceList')
            ->where('records.data.0.due', '47.09')->where('counterUrl', null)->where('jobsUrl', null)->where('exportUrl', route('exports.invoices')));
        $this->get(route('invoices.show', $invoice))->assertOk()->assertInertia(fn (AssertableInertia $page) => $page->component('SalesInvoiceDetails')
            ->where('payment.due', '47.09')->where('payment.postUrl', null)->where('voidUrl', null)->where('counterUrl', null)
            ->where('postUrl', null));
        $this->get(route('reports.sales'))->assertOk()->assertInertia(fn (AssertableInertia $page) => $page->component('SalesReport'));
        $this->get(route('reports.dues'))->assertOk()->assertInertia(fn (AssertableInertia $page) => $page->component('DuesReport')
            ->where('total', '47.09')->where('rows.0.phone', '+8801700000001')->where('rows.0.url', null)
            ->where('exportUrl', route('exports.dues')));
    }

    public function test_nothing_new_can_be_recorded_after_expiry(): void
    {
        [, $tenant, $branch] = $this->shop('closed-shop');
        $job = $this->createJob($tenant, $branch);
        $invoice = $this->issueInvoice($job);
        $second = $this->createJob($tenant, $branch);
        $this->expire($tenant);
        $counts = fn (): array => array_map(fn (string $table): int => DB::table($table)->count(), ['service_jobs', 'invoices', 'payments', 'expenses', 'journal_entries']);
        $before = $counts();

        foreach ([
            route('invoices.receive', $invoice) => $this->payment('1.00'),
            route('invoices.void.post', $invoice) => ['reason' => 'Wrong price'],
            route('invoices.post', $second) => [],
            route('invoices.counter.post') => ['branch_id' => $branch, 'submission' => Str::uuid()->toString(), 'items' => []],
            route('jobs.store') => ['branch_id' => $branch, 'submission' => Str::uuid()->toString()],
            route('expenses.post') => ['branch_id' => $branch, 'idempotency_key' => Str::uuid()->toString(), 'category' => '5100',
                'description' => 'Synthetic supplies', 'expense_date' => '2026-12-27', 'amount' => '10.20', 'method' => 'cash'],
            route('cash-shifts.open') => ['branch_id' => $branch, 'opening_amount' => '100.00'],
        ] as $url => $input) {
            $this->post($url, $input)->assertForbidden();
        }
        foreach (['invoices.counter', 'invoices.jobs', 'jobs.index', 'expenses.index', 'cashbook.index', 'cash-shifts.index'] as $route) {
            $this->get(route($route))->assertForbidden();
        }
        $this->get(route('invoices.void.form', $invoice))->assertForbidden();

        $this->assertSame($before, $counts());
    }

    public function test_only_people_who_handle_money_read_an_expired_shop_and_only_a_plan_that_had_billing_opens_it(): void
    {
        [$owner, $tenant, $branch] = $this->shop('roles-shop');
        $this->issueInvoice($this->createJob($tenant, $branch));
        $cashier = $this->member($tenant, $branch, 'cashier');
        $operator = $this->member($tenant, $branch, 'operator');
        $this->expire($tenant);

        $this->actingAs($cashier)->get(route('invoices.index'))->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page->where('exportUrl', null));
        // The bulk download is for those who look after the money, not for everyone at the counter.
        $this->get(route('exports.invoices'))->assertForbidden();
        $this->actingAs($operator)->get(route('invoices.index'))->assertForbidden();
        $this->get(route('reports.dues'))->assertForbidden();

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M12']])]);
        $this->actingAs($owner)->get(route('invoices.index'))->assertForbidden();
        $this->get(route('exports.dues'))->assertForbidden();

        DB::table('subscriptions')->where('tenant_id', $tenant)->delete();
        $this->get(route('invoices.index'))->assertForbidden();
    }

    public function test_the_refusal_page_says_the_plan_ran_out_and_gives_the_owner_the_way_to_renew(): void
    {
        [$owner, $tenant, $branch] = $this->shop('refused-shop');
        $cashier = $this->member($tenant, $branch, 'cashier');
        $renew = 'href="'.route('subscription.billing.show', 'refused-shop').'"';
        $owner->forceFill(['locale' => 'en'])->save();
        $cashier->forceFill(['locale' => 'en'])->save();

        // With a running plan, a refusal keeps the ordinary words.
        $this->actingAs($cashier)->get(route('expenses.index'))->assertForbidden()
            ->assertSee(e(trans('errors.codes.403.title', [], 'en')), false)->assertDontSee($renew, false);

        $this->expire($tenant);
        $this->actingAs($cashier)->get(route('invoices.counter'))->assertForbidden()
            ->assertSee(e(trans('errors.codes.expired_staff.text', [], 'en')), false)->assertDontSee($renew, false);
        $this->actingAs($owner)->get(route('invoices.counter'))->assertForbidden()
            ->assertSee(e(trans('errors.codes.expired_owner.text', [], 'en')), false)->assertSee($renew, false);
        $owner->forceFill(['locale' => 'bn'])->save();
        $this->actingAs($owner)->get(route('invoices.counter'))->assertForbidden()
            ->assertSee(e(trans('errors.codes.expired_owner.text', [], 'bn')), false);
    }

    public function test_the_dashboard_says_why_the_shop_is_closed_and_keeps_the_reading_links(): void
    {
        [$owner, $tenant, $branch] = $this->shop('notice-shop');
        $cashier = $this->member($tenant, $branch, 'cashier');
        $this->actingAs($owner)->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('planNotice', null));

        $this->expire($tenant);
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('planNotice.endedAt', '2026-12-26T06:00:00+00:00')->where('planNotice.startsAt', null)
            ->where('planNotice.renewUrl', route('subscription.billing.show', 'notice-shop'))
            ->where('shopMenu.urls.invoices', route('invoices.index'))->where('shopMenu.urls.salesReport', route('reports.sales'))
            ->where('shopMenu.urls.duesReport', route('reports.dues'))->where('shopMenu.urls.counter', null)
            ->where('shopMenu.urls.cashbook', null)->where('shopMenu.urls.expenses', null));
        $this->actingAs($cashier)->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('planNotice.renewUrl', null)->where('shopMenu.urls.duesReport', route('reports.dues')));

        // A renewal that has been paid for but has not started yet is said too.
        $plan = DB::table('plans')->where('code', 'notice-shop')->value('id');
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->addDays(2), 'ends_at' => now()->addDays(32),
            'terms_snapshot' => json_encode(['modules' => ['M12', 'M13']]), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->actingAs($owner)->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('planNotice.startsAt', '2026-12-29T06:00:00+00:00'));
        $this->get(route('subscription.show'))->assertInertia(fn (AssertableInertia $page) => $page->component('ShopSubscription')
            ->where('subscription.state', 'expired')->where('scheduled.terms.modules', ['M12', 'M13']));

        DB::table('subscriptions')->where('tenant_id', $tenant)->delete();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('planNotice.endedAt', null)->where('planNotice.renewUrl', route('subscription.show'))
            ->where('shopMenu.urls.invoices', null));
    }

    public function test_the_downloads_hold_the_selected_branch_only_and_are_safe_to_open_in_a_spreadsheet(): void
    {
        $this->withoutMiddleware(ThrottleRequests::class);
        [$owner, $tenant, $branch] = $this->shop('csv-shop');
        $customer = $this->customer($tenant, '=HYPERLINK("http://example.test")', '+8801700000001');
        $paid = $this->issueInvoice($this->createJob($tenant, $branch, $customer));
        $this->post(route('invoices.receive', $paid), $this->payment('57.09'))->assertSessionHasNoErrors();
        $this->issueInvoice($this->createJob($tenant, $branch));
        $wrong = $this->issueInvoice($this->createJob($tenant, $branch, $customer));
        $this->post(route('invoices.void.post', $wrong), ['reason' => 'Wrong price'])->assertSessionHasNoErrors();

        $other = DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->issueInvoice($this->createJob($tenant, $other));
        $this->withSession(['workspace_branch' => $branch]);
        $this->expire($tenant);

        $response = $this->get(route('exports.invoices'))->assertOk()
            ->assertHeader('Content-Type', 'text/csv; charset=UTF-8')
            ->assertHeader('Content-Disposition', 'attachment; filename=invoices-2026-12-27.csv')
            ->assertHeader('Cache-Control', 'no-store, private');
        $this->assertSame([
            array_values(trans('sales_exports.invoices', [], 'bn')),
            ['INV-00000001', '2026-12-27 12:00', '\'=HYPERLINK("http://example.test")', '01700-000001', '57.09', '57.09', '0.00', trans('sales_exports.state.posted', [], 'bn')],
            ['INV-00000002', '2026-12-27 12:00', '', '', '57.09', '0.00', '57.09', trans('sales_exports.state.posted', [], 'bn')],
            ['INV-00000003', '2026-12-27 12:00', '\'=HYPERLINK("http://example.test")', '01700-000001', '57.09', '0.00', '0.00', trans('sales_exports.state.void', [], 'bn')],
        ], $this->csv($response->streamedContent()));

        $this->assertSame([
            array_values(trans('sales_exports.dues', [], 'bn')),
            ['', '', 'INV-00000002', '2026-12-27 12:00', '57.09', '57.09'],
        ], $this->csv($this->get(route('exports.dues'))->assertOk()->streamedContent()));

        $audit = DB::table('audit_logs')->where('event_code', 'report.exported')->orderBy('id')->get();
        $this->assertSame([[$tenant, $owner->id, $branch], [$tenant, $owner->id, $branch]],
            $audit->map(fn (object $row): array => [(int) $row->tenant_id, (int) $row->user_id, (int) $row->subject_ref])->all());

        // Without the customer module there is no number to give out.
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M13']])]);
        $rows = $this->csv($this->get(route('exports.invoices'))->assertOk()->streamedContent());
        $this->assertSame('', $rows[1][3]);
    }

    public function test_text_that_a_spreadsheet_would_read_as_a_formula_is_quoted(): void
    {
        foreach (['=1+1', '+1', '-1', '@SUM(A1)', "\tx", "\rx"] as $value) {
            $this->assertSame("'".$value, SalesExports::text($value));
        }
        $this->assertSame('রহিম', SalesExports::text('রহিম'));
        $this->assertSame('', SalesExports::text(null));
        $this->assertSame('01700-000001', SalesExports::phone('+8801700000001'));
        $this->assertSame('01700-000001', SalesExports::phone('01700000001'));
        $this->assertSame("'+4420000000", SalesExports::phone('+4420000000'));
        $this->assertSame('', SalesExports::phone(null));
    }

    /** @return list<list<string>> */
    private function csv(string $content): array
    {
        $this->assertStringStartsWith("\xEF\xBB\xBF", $content);

        return array_map(fn (string $line): array => str_getcsv($line, escape: ''), explode("\n", rtrim(substr($content, 3), "\n")));
    }

    private function expire(int $tenant): void
    {
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['starts_at' => now()->subDays(31), 'ends_at' => now()->subDay()]);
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

    private function customer(int $tenant, string $name, string $phone): int
    {
        return DB::table('customers')->insertGetId([
            'tenant_id' => $tenant, 'name' => $name, 'phone' => $phone, 'created_at' => now(), 'updated_at' => now(),
        ]);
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

    /** @return array{amount: string, method: string, reference: ?string, idempotency_key: string} */
    private function payment(string $amount): array
    {
        return ['amount' => $amount, 'method' => 'cash', 'reference' => null, 'idempotency_key' => Str::uuid()->toString()];
    }
}
