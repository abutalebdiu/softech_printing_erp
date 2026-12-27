<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

/** Search, sort, totals and chosen days on the lists, and that none of them reaches another shop's rows. */
class RemainingListsTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->travelTo(Carbon::parse('2026-12-20 06:00:00', 'UTC'));
    }

    public function test_customers_are_sorted_by_name_or_by_when_they_were_added_with_a_total(): void
    {
        [, $tenant] = $this->shop('more-customers');
        $zeta = $this->customer($tenant, 'Synthetic Zeta');
        $alpha = $this->customer($tenant, 'Synthetic Alpha');

        $this->assertRows(route('customers.index'), 'customers', 'id', [$alpha, $zeta]);
        $this->assertRows(route('customers.index', ['sort' => 'name', 'dir' => 'desc']), 'customers', 'id', [$zeta, $alpha]);
        $this->assertRows(route('customers.index', ['sort' => 'added']), 'customers', 'id', [$alpha, $zeta]);
        $this->assertRows(route('customers.index', ['sort' => 'added', 'dir' => 'asc']), 'customers', 'id', [$zeta, $alpha]);
        $this->get(route('customers.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('customers.total', 2)->where('query', ['q' => '', 'sort' => 'name', 'dir' => 'asc'])->has('customers.data.0.added'));
    }

    public function test_jobs_and_bills_can_be_limited_to_days_counted_in_bangladesh(): void
    {
        [, $tenant, $branch] = $this->shop('more-days');
        // 23:59 on the 18th and 00:00 on the 19th in Bangladesh.
        $this->job($tenant, $branch, 'JOB-1001', '2026-12-18 17:59:00');
        $this->job($tenant, $branch, 'JOB-1002', '2026-12-18 18:00:00');
        $numbers = fn (array $query, array $expected) => $this->assertRows(route('jobs.index', $query), 'jobs', 'number', $expected);

        $numbers(['from' => '2026-12-19'], ['JOB-1002']);
        $numbers(['to' => '2026-12-18'], ['JOB-1001']);
        $numbers(['from' => '2026-12-18', 'to' => '2026-12-19'], ['JOB-1002', 'JOB-1001']);
        $numbers(['from' => '2026-12-19', 'to' => '2026-12-18'], []);
        // Text that is not a real day is ignored, not an error.
        foreach (['2026-02-30', 'yesterday', '1999-01-01', "2026-12-19' OR 1=1"] as $bad) {
            $numbers(['from' => $bad], ['JOB-1002', 'JOB-1001']);
        }
        $this->get(route('jobs.index', ['from' => '2026-12-19', 'to' => '2026-12-19', 'q' => 'JOB']))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('query', ['q' => 'JOB', 'sort' => 'created', 'dir' => 'desc', 'from' => '2026-12-19', 'to' => '2026-12-19'])
            ->where('filters.1.url', fn (string $url) => str_contains($url, 'from=2026-12-19') && str_contains($url, 'to=2026-12-19')));

        $service = $this->service($tenant);
        $this->travelTo(Carbon::parse('2026-12-18 17:59:00', 'UTC'));
        $first = $this->sale($branch, $service, '10.00');
        $this->travelTo(Carbon::parse('2026-12-18 18:00:00', 'UTC'));
        $second = $this->sale($branch, $service, '20.00');
        $this->assertRows(route('invoices.index', ['from' => '2026-12-19']), 'records', 'id', [$second]);
        $this->assertRows(route('invoices.index', ['to' => '2026-12-18']), 'records', 'id', [$first]);
        $this->assertRows(route('invoices.index', ['from' => '2026-12-18', 'to' => '2026-12-19', 'sort' => 'total', 'dir' => 'asc']), 'records', 'id', [$first, $second]);
        $this->assertRows(route('invoices.index', ['due' => 1, 'from' => '2026-12-19']), 'records', 'id', [$second]);
    }

    public function test_services_and_categories_are_sorted_and_keep_the_state_filter(): void
    {
        [, $tenant] = $this->shop('more-catalog');
        $category = DB::table('service_categories')->insertGetId(['tenant_id' => $tenant, 'code' => 'PRINT', 'name_bn' => 'প্রিন্ট', 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $service = fn (string $code, string $name, string $price, bool $active) => DB::table('services')->insertGetId([
            'tenant_id' => $tenant, 'category_id' => $category, 'code' => $code, 'name_bn' => $name, 'name_en' => $code, 'unit' => 'page', 'base_price' => $price,
            'active' => $active, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $cheap = $service('BBB', 'খ কপি', '2.00', true);
        $dear = $service('CCC', 'গ লেমিনেশন', '100.00', true);
        $off = $service('AAA', 'ক বাঁধাই', '10.00', false);
        $index = fn (array $query) => route('catalog.services.index', ['shop' => 'more-catalog'] + $query);

        $this->assertRows($index([]), 'entries', 'id', [$cheap, $dear, $off]);
        $this->assertRows($index(['sort' => 'name']), 'entries', 'id', [$off, $cheap, $dear]);
        // 100.00 is larger than 10.00 and 2.00, which plain text comparison would get wrong.
        $this->assertRows($index(['sort' => 'price']), 'entries', 'id', [$dear, $off, $cheap]);
        $this->assertRows($index(['sort' => 'price', 'dir' => 'asc', 'state' => 'active']), 'entries', 'id', [$cheap, $dear]);
        $this->assertRows($index(['q' => 'লেমি']), 'entries', 'id', [$dear]);
        $this->get($index(['state' => 'inactive', 'sort' => 'name']))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('state', 'inactive')->where('entries.total', 1)->where('query', ['q' => '', 'sort' => 'name', 'dir' => 'asc']));
        $this->get(route('catalog.categories.index', ['shop' => 'more-catalog', 'sort' => 'price']))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('query.sort', 'order')->where('entries.total', 1));
    }

    public function test_saved_quotes_printers_templates_and_staff_are_found_and_sorted_inside_the_shop(): void
    {
        [, $otherTenant, $otherBranch] = $this->shop('more-other');
        $this->printer($otherBranch, 'OTHER', 'Synthetic Other Printer');
        $this->quoteRow($otherTenant, $otherBranch, 'QT-9999', '5.00', 'Synthetic other note');

        [, $tenant, $branch] = $this->shop('more-mine');
        $this->printer($branch, 'ZED', 'Synthetic Zed Printer');
        $this->printer($branch, 'ABE', 'Synthetic Abe Printer');
        $this->assertRows(route('printers.index'), 'profiles', 'code', ['ZED', 'ABE']);
        $this->assertRows(route('printers.index', ['sort' => 'name']), 'profiles', 'code', ['ABE', 'ZED']);
        $this->assertRows(route('printers.index', ['q' => 'zed']), 'profiles', 'code', ['ZED']);
        $this->assertRows(route('printers.index', ['q' => 'Other']), 'profiles', 'code', []);

        $this->quoteRow($tenant, $branch, 'QT-0001', '9.00', 'Synthetic wedding cards');
        $this->quoteRow($tenant, $branch, 'QT-0002', '100.00', 'Synthetic school sheets');
        $this->assertRows(route('print.quotes'), 'quotes', 'number', ['QT-0002', 'QT-0001']);
        $this->assertRows(route('print.quotes', ['sort' => 'total', 'dir' => 'asc']), 'quotes', 'number', ['QT-0001', 'QT-0002']);
        $this->assertRows(route('print.quotes', ['q' => 'wedding']), 'quotes', 'number', ['QT-0001']);
        $this->assertRows(route('print.quotes', ['q' => '9999']), 'quotes', 'number', []);

        $this->post(route('templates.starters'))->assertSessionHasNoErrors();
        $titles = DB::table('templates')->where('tenant_id', $tenant)->orderBy('title_bn')->pluck('title_bn');
        $this->get(route('templates.index', ['sort' => 'title']))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('templates.total', $titles->count())->where('templates.data.0.title_bn', $titles->first()));
        $this->get(route('templates.index', ['q' => $titles->last()]))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('templates.total', 1)->where('templates.data.0.title_bn', $titles->last()));

        $member = User::factory()->create(['name' => 'Synthetic Aaron Worker', 'email' => 'aaron.worker@example.test']);
        DB::table('memberships')->insert(['tenant_id' => $tenant, 'user_id' => $member->id, 'all_branches' => true, 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        $staff = fn (array $query) => route('manage.staff.index', ['shop' => 'more-mine'] + $query);
        $this->get($staff(['q' => 'aaron.worker@']))->assertInertia(fn (AssertableInertia $page) => $page->where('members.total', 1)->where('members.data.0.name', 'Synthetic Aaron Worker'));
        $this->get($staff(['sort' => 'name', 'dir' => 'desc']))->assertInertia(fn (AssertableInertia $page) => $page->where('members.total', 2));
        $this->get($staff(['q' => 'nobody by this name']))->assertInertia(fn (AssertableInertia $page) => $page->where('members.total', 0));
    }

    public function test_bank_transfers_are_found_by_reference_or_invoice_and_sorted_by_amount(): void
    {
        [, $tenant, $branch] = $this->shop('more-bank');
        $service = $this->service($tenant);
        $this->pay($this->sale($branch, $service, '500.00'), '40.00', 'SYN-REF-ALPHA');
        $this->travel(1)->minutes();
        $this->pay($this->sale($branch, $service, '500.00'), '9.00', 'SYN-REF-BETA');

        $this->assertRows(route('bank-reconciliation.index'), 'records', 'reference', ['SYN-REF-BETA', 'SYN-REF-ALPHA']);
        $this->assertRows(route('bank-reconciliation.index', ['sort' => 'amount']), 'records', 'reference', ['SYN-REF-ALPHA', 'SYN-REF-BETA']);
        $this->assertRows(route('bank-reconciliation.index', ['q' => 'alpha']), 'records', 'reference', ['SYN-REF-ALPHA']);
        $this->assertRows(route('bank-reconciliation.index', ['q' => (string) DB::table('invoices')->orderByDesc('id')->value('invoice_no')]), 'records', 'reference', ['SYN-REF-BETA']);
        $this->get(route('bank-reconciliation.index', ['matched' => '1']))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('query.sort', 'matched')->where('records.total', 0));
    }

    public function test_a_shops_support_requests_are_searched_with_closed_ones_last(): void
    {
        [$otherOwner, $otherTenant] = $this->shop('more-help-other');
        $this->ticket($otherTenant, $otherOwner, 'Synthetic other printer problem', 'open', '2026-12-20 05:00:00');
        [$owner, $tenant] = $this->shop('more-help');
        $this->ticket($tenant, $owner, 'Synthetic billing question', 'closed', '2026-12-20 05:30:00');
        $this->ticket($tenant, $owner, 'Synthetic printer problem', 'open', '2026-12-19 05:00:00');
        $index = fn (array $query) => route('support.index', ['shop' => 'more-help'] + $query);

        $this->assertRows($index([]), 'tickets', 'subject', ['Synthetic printer problem', 'Synthetic billing question']);
        $this->assertRows($index(['sort' => 'subject']), 'tickets', 'subject', ['Synthetic billing question', 'Synthetic printer problem']);
        $this->assertRows($index(['q' => 'printer']), 'tickets', 'subject', ['Synthetic printer problem']);
    }

    public function test_platform_lists_are_searched_and_sorted(): void
    {
        [$firstOwner, $firstTenant] = $this->shop('more-first');
        [$secondOwner, $secondTenant] = $this->shop('more-second');
        DB::table('tenants')->where('id', $firstTenant)->update(['name_bn' => 'যমুনা স্টুডিও']);
        DB::table('tenants')->where('id', $secondTenant)->update(['name_bn' => 'আলো প্রেস']);
        $this->ticket($firstTenant, $firstOwner, 'Synthetic first request', 'open', '2026-12-19 05:00:00');
        $this->ticket($secondTenant, $secondOwner, 'Synthetic second request', 'open', '2026-12-20 05:00:00');
        foreach ([['WINTER', '2026-12-01'], ['AUTUMN', '2026-12-02']] as [$code, $day]) {
            DB::table('coupons')->insert([
                'scope_key' => 'platform', 'code' => $code, 'discount_type' => 'percent', 'value' => '10.00', 'starts_at' => $day.' 00:00:00', 'ends_at' => '2027-01-31 00:00:00',
                'active' => true, 'created_at' => $day.' 00:00:00', 'updated_at' => $day.' 00:00:00',
            ]);
        }
        foreach ([['about', 'আমাদের কথা'], ['terms', 'শর্তাবলী']] as [$slug, $title]) {
            DB::table('site_pages')->insert([
                'scope_key' => 'platform', 'slug' => $slug, 'title_bn' => $title, 'body_bn' => 'লেখা', 'state' => 'draft', 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        $this->signInAsPlatform();

        $this->assertRows(route('admin.shops.index', ['status' => 'active']), 'shops', 'name_bn', ['যমুনা স্টুডিও', 'আলো প্রেস']);
        $this->assertRows(route('admin.shops.index', ['status' => 'active', 'sort' => 'name']), 'shops', 'name_bn', ['আলো প্রেস', 'যমুনা স্টুডিও']);
        $this->assertRows(route('admin.shops.index', ['status' => 'active', 'q' => 'more-second']), 'shops', 'name_bn', ['আলো প্রেস']);

        $this->assertRows(route('admin.support.index'), 'tickets', 'subject', ['Synthetic first request', 'Synthetic second request']);
        $this->assertRows(route('admin.support.index', ['sort' => 'latest']), 'tickets', 'subject', ['Synthetic second request', 'Synthetic first request']);
        $this->assertRows(route('admin.support.index', ['q' => 'more-second']), 'tickets', 'subject', ['Synthetic second request']);
        $this->assertRows(route('admin.support.index', ['q' => 'যমুনা']), 'tickets', 'subject', ['Synthetic first request']);

        $this->assertRows(route('admin.coupons.index'), 'coupons', 'code', ['AUTUMN', 'WINTER']);
        $this->assertRows(route('admin.coupons.index', ['sort' => 'code', 'dir' => 'desc']), 'coupons', 'code', ['WINTER', 'AUTUMN']);
        $this->assertRows(route('admin.coupons.index', ['q' => 'wint']), 'coupons', 'code', ['WINTER']);

        $this->assertRows(route('admin.pages.index', ['q' => 'about']), 'pages', 'slug', ['about']);
        $this->assertRows(route('admin.pages.index', ['q' => 'শর্ত']), 'pages', 'slug', ['terms']);
        $this->get(route('admin.pages.index', ['sort' => 'title']))->assertInertia(fn (AssertableInertia $page) => $page->where('pages.total', 2)->where('query.sort', 'title'));

        $this->get(route('admin.billing.index', ['q' => 'no such reference']))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('payments.total', 0)->where('query.q', 'no such reference'));
    }

    private function assertRows(string $url, string $prop, string $key, array $expected): void
    {
        $this->get($url)->assertOk()->assertInertia(fn (AssertableInertia $page) => $page
            ->where($prop.'.data', fn ($rows) => collect($rows)->pluck($key)->all() === $expected));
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
            'staff_limit' => 5, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDays(10), 'ends_at' => now()->addDays(30),
            'terms_snapshot' => json_encode(['modules' => array_map(fn (int $number): string => sprintf('M%02d', $number), range(1, 39))]),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $branch]);

        return [$owner, $tenant, $branch];
    }

    private function signInAsPlatform(): void
    {
        $authenticator = new Google2FA;
        $secret = $authenticator->generateSecretKey();
        $admin = User::factory()->create([
            'platform_shop_reviewer' => true, 'platform_plan_manager' => true, 'platform_billing_reviewer' => true, 'two_factor_secret' => $secret,
        ]);
        $this->actingAs($admin)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $authenticator->getCurrentOtp($secret)])->assertRedirect();
        $this->actingAs($admin->fresh());
    }

    private function customer(int $tenant, string $name): int
    {
        return DB::table('customers')->insertGetId(['tenant_id' => $tenant, 'name' => $name, 'created_at' => now(), 'updated_at' => now()]);
    }

    private function job(int $tenant, int $branch, string $number, string $created): void
    {
        DB::table('service_jobs')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'job_no' => $number, 'public_ref' => hash('sha256', $tenant.$number),
            'source' => 'counter', 'status' => 'received', 'priority' => 'normal', 'created_at' => $created, 'updated_at' => $created,
        ]);
    }

    private function service(int $tenant): int
    {
        $category = DB::table('service_categories')->insertGetId(['tenant_id' => $tenant, 'code' => 'COPYING', 'name_bn' => 'কপি', 'active' => true, 'created_at' => now(), 'updated_at' => now()]);

        return DB::table('services')->insertGetId([
            'tenant_id' => $tenant, 'category_id' => $category, 'code' => 'COPY', 'name_bn' => 'কপি', 'unit' => 'page', 'base_price' => '10.00',
            'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function sale(int $branch, int $service, string $price): int
    {
        $key = Str::uuid()->toString();
        DB::table('services')->where('id', $service)->update(['base_price' => $price]);
        $this->post(route('invoices.counter.post'), [
            'branch_id' => $branch, 'submission' => $key, 'items' => [['service_id' => $service, 'quantity' => '1', 'quoted_price' => $price, 'quoted_unit' => 'page']],
        ])->assertSessionHasNoErrors();

        return DB::table('invoices')->where('counter_key', $key)->value('id');
    }

    private function pay(int $invoice, string $amount, string $reference): void
    {
        $this->post(route('invoices.receive', $invoice), [
            'amount' => $amount, 'reference' => $reference, 'method' => 'bank', 'idempotency_key' => Str::uuid()->toString(),
        ])->assertSessionHasNoErrors();
    }

    private function printer(int $branch, string $code, string $name): void
    {
        $this->post(route('printers.store'), [
            'branch_id' => $branch, 'code' => $code, 'name' => $name, 'kind' => 'document', 'paper_sizes' => ['A4'], 'default_paper' => 'A4',
            'copies' => '1', 'color_mode' => 'grayscale',
        ])->assertSessionHasNoErrors();
    }

    private function quoteRow(int $tenant, int $branch, string $number, string $total, string $note): void
    {
        $card = DB::table('print_rate_cards')->where('tenant_id', $tenant)->value('id')
            ?? DB::table('print_rate_cards')->insertGetId(['tenant_id' => $tenant, 'version' => 1, 'rules' => '{}', 'created_at' => now()]);
        DB::table('quotes')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'rate_card_id' => $card, 'quote_no' => $number, 'version' => 1, 'state' => 'draft',
            'public_ref' => hash('sha256', $tenant.$number), 'note' => $note, 'total' => $total, 'totals_snapshot' => json_encode(['input' => []]),
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function ticket(int $tenant, User $opener, string $subject, string $state, string $last): void
    {
        DB::table('support_tickets')->insert([
            'tenant_id' => $tenant, 'opened_by' => $opener->id, 'subject' => $subject, 'state' => $state, 'priority' => 'normal',
            'last_message_at' => $last, 'created_at' => $last, 'updated_at' => $last,
        ]);
    }
}
