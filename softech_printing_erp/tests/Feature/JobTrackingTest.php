<?php

namespace Tests\Feature;

use App\JobTracking;
use App\Models\User;
use App\Money;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

/** The private link a shop gives a customer to see one job without signing in. */
class JobTrackingTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        // Midday in Dhaka, so that "today" does not change in the middle of a test.
        $this->travelTo(Carbon::parse('2026-12-28 06:00:00', 'UTC'));
    }

    public function test_the_shop_makes_a_link_shown_once_and_the_customer_sees_only_the_work(): void
    {
        [$owner, $tenant, $branch] = $this->shop('track-link');
        DB::table('branches')->where('id', $branch)->update(['phone' => '01700-000000', 'address' => 'Station Road']);
        $operator = $this->member($tenant, $branch, 'operator');
        $copy = $this->service($tenant, 'COPY', '10.00', 'page');
        $customer = $this->customer($tenant, 'Private Customer Name', '01911111111');
        $job = $this->actingAs($operator)->createJob($branch, [$this->line($copy, '2', '10.00')], [
            'customer_id' => $customer, 'priority' => 'urgent', 'notes' => 'Secret counter note', 'due_at' => '2026-12-29T17:00',
        ]);
        $this->get(route('jobs.show', $job))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('tracking.active', false)->where('tracking.issued', null)->where('tracking.canShare', true));

        $this->post(route('jobs.tracking.store', $job))->assertRedirect(route('jobs.show', $job))->assertSessionHas('tracking.link');
        $url = session('tracking.link');
        $token = Str::afterLast($url, '/');

        $this->assertSame(JobTracking::TOKEN_LENGTH, strlen($token));
        $this->assertDatabaseHas('service_jobs', ['id' => $job, 'tracking_token_hash' => hash('sha256', $token), 'tracking_expires_at' => null, 'version' => 1]);
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'job.tracking_link_created')->count());
        $this->get(route('jobs.show', $job))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('tracking.issued', $url)->where('tracking.active', true));
        // The link cannot be read back later.
        $this->get(route('jobs.show', $job))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('tracking.issued', null)->where('tracking.active', true));

        $this->signOut();
        $response = $this->get($url)->assertOk()
            ->assertHeader('Referrer-Policy', 'no-referrer')->assertHeader('X-Robots-Tag', 'noindex, nofollow, noarchive')
            ->assertSee('JOB-1001')->assertSee('COPY')->assertSee('পরীক্ষার দোকান')->assertSee('Station Road')->assertSee('tel:01700000000', false)
            ->assertSee(trans('tracking.heading.received', [], 'bn'))->assertSee('দেওয়ার কথা: ২৯ ডিসেম্বর ২০২৬')
            ->assertDontSee('Private Customer Name')->assertDontSee('01911111111')->assertDontSee('Secret counter note')
            ->assertDontSee($operator->name)->assertDontSee('জরুরি');
        $this->assertStringContainsString('no-store', $response->headers->get('Cache-Control'));
        $this->assertStringNotContainsString($token, json_encode(session()->all()));

        $response->assertSee('২ পৃষ্ঠা');
        $this->get($url.'?lang=en')->assertOk()->assertSee(trans('tracking.heading.received', [], 'en'))->assertSee('Expected by 29 December 2026')
            ->assertSee('2 pages');
    }

    public function test_the_money_on_the_link_follows_the_bill(): void
    {
        $this->assertSame('৳১২,৩৪,৫৬৭.৫০', Money::taka('1234567.5', 'bn'));
        $this->assertSame('৳1,234,567.50', Money::taka('1234567.5', 'en'));
        $this->assertSame('৳০.০০', Money::taka('0', 'bn'));

        [$owner, $tenant, $branch] = $this->shop('track-money');
        $copy = $this->service($tenant, 'COPY', '10.00', 'page');
        $banner = $this->service($tenant, 'BANNER', '50.00', 'hour');
        $job = $this->createJob($branch, [$this->line($copy, '2', '10.00'), $this->line($banner, '1', '50.00')]);
        $url = $this->share($job);

        $this->get($url.'?lang=en')->assertSee('2 pages')->assertSee('1 hour')->assertDontSee('1 hours');
        $this->get($url.'?lang=bn')->assertSee('৳৭০.০০')->assertSee(trans('tracking.not_billed', [], 'bn'))->assertDontSee(trans('tracking.due_amount', [], 'bn'));

        $this->post(route('invoices.post', $job))->assertSessionHasNoErrors();
        $invoice = (int) DB::table('invoices')->value('id');
        $this->pay($invoice, '30.00');
        $this->get($url)->assertSee('বিল INV-00000001')->assertSee('৳৭০.০০')->assertSee('৳৩০.০০')->assertSee('৳৪০.০০')
            ->assertSee(trans('tracking.due_amount', [], 'bn'))->assertDontSee(trans('tracking.settled', [], 'bn'));

        $this->pay($invoice, '40.00');
        $this->get($url)->assertSee(trans('tracking.settled', [], 'bn'))->assertDontSee(trans('tracking.due_amount', [], 'bn'));

        // A shop whose package has no billing shows no money at all.
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M12']])]);
        $this->get($url)->assertOk()->assertDontSee('৳')->assertDontSee('INV-00000001');
    }

    public function test_a_new_link_or_turning_it_off_stops_the_old_one(): void
    {
        [$owner, $tenant, $branch] = $this->shop('track-revoke');
        $job = $this->createJob($branch, [$this->line($this->service($tenant, 'COPY', '10.00', 'page'), '1', '10.00')]);
        $first = $this->share($job);
        $second = $this->share($job);

        $this->assertNotSame($first, $second);
        $this->get($first)->assertNotFound()->assertSee(trans('tracking.gone_title', [], 'bn'))->assertDontSee('JOB-1001');
        $this->get($second)->assertOk();

        $this->delete(route('jobs.tracking.destroy', $job))->assertRedirect(route('jobs.show', $job));
        $this->get($second)->assertNotFound()->assertSee(trans('tracking.gone_title', [], 'bn'));
        $this->assertDatabaseHas('service_jobs', ['id' => $job, 'tracking_token_hash' => null, 'tracking_expires_at' => null]);
        // Turning off a link that is already off writes nothing.
        $this->delete(route('jobs.tracking.destroy', $job))->assertRedirect(route('jobs.show', $job));
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'job.tracking_link_revoked')->count());
    }

    public function test_the_link_runs_out_thirty_days_after_the_work_is_handed_over_or_cancelled(): void
    {
        [$owner, $tenant, $branch] = $this->shop('track-expiry');
        $copy = $this->service($tenant, 'COPY', '10.00', 'page');
        $delivered = $this->createJob($branch, [$this->line($copy, '1', '10.00')]);
        $cancelled = $this->createJob($branch, [$this->line($copy, '1', '10.00')]);
        $url = $this->share($delivered);

        foreach (['processing', 'ready', 'delivered'] as $step => $status) {
            $this->post(route('jobs.status', $delivered), ['status' => $status, 'version' => $step + 1, 'confirm_unpaid' => true])->assertSessionHasNoErrors();
        }
        $this->post(route('jobs.status', $cancelled), ['status' => 'cancelled', 'version' => 1, 'note' => 'Not wanted'])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('service_jobs', ['id' => $delivered, 'tracking_expires_at' => '2027-01-27 06:00:00']);

        // A link made later for closed work still ends thirty days after the work closed, not after the link was made.
        $this->travel(10)->days();
        $late = $this->share($cancelled);
        $this->assertDatabaseHas('service_jobs', ['id' => $cancelled, 'tracking_expires_at' => '2027-01-27 06:00:00']);
        $this->get($late)->assertOk()->assertSee(trans('tracking.heading.cancelled', [], 'bn'))->assertDontSee('৳')->assertDontSee('Not wanted');

        $this->travel(19)->days();
        $this->get($url)->assertOk()->assertSee(trans('tracking.heading.delivered', [], 'bn'));

        $this->travel(2)->days();
        $this->get($url)->assertNotFound();
        $this->get($late)->assertNotFound();
        $this->post(route('jobs.tracking.store', $delivered))->assertRedirect(route('jobs.show', $delivered))->assertSessionHasErrors('tracking');
        $this->get(route('jobs.show', $delivered))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('tracking.active', false)->where('tracking.canShare', false));
    }

    public function test_only_the_people_who_handle_jobs_in_this_shop_can_make_or_stop_a_link(): void
    {
        [$owner, $tenant, $branch] = $this->shop('track-roles');
        $job = $this->createJob($branch, [$this->line($this->service($tenant, 'COPY', '10.00', 'page'), '1', '10.00')]);

        foreach (['cashier', 'accountant'] as $role) {
            $this->actingAs($this->member($tenant, $branch, $role));
            $this->post(route('jobs.tracking.store', $job))->assertForbidden();
            $this->delete(route('jobs.tracking.destroy', $job))->assertForbidden();
        }
        foreach (['manager', 'operator'] as $role) {
            $this->actingAs($this->member($tenant, $branch, $role))->post(route('jobs.tracking.store', $job))->assertSessionHas('tracking.link');
        }

        [$stranger] = $this->shop('track-other');
        $this->actingAs($stranger)->post(route('jobs.tracking.store', $job))->assertNotFound();
        $this->delete(route('jobs.tracking.destroy', $job))->assertNotFound();
        $this->assertNotNull(DB::table('service_jobs')->where('id', $job)->value('tracking_token_hash'));

        $this->signOut();
        $this->post(route('jobs.tracking.store', $job))->assertRedirect(route('login'));
    }

    public function test_the_link_stops_with_the_shop_and_outlives_an_expired_plan(): void
    {
        [$owner, $tenant, $branch] = $this->shop('track-shop');
        $job = $this->createJob($branch, [$this->line($this->service($tenant, 'COPY', '10.00', 'page'), '1', '10.00')]);
        $url = $this->share($job);
        $this->signOut();

        DB::table('tenants')->where('id', $tenant)->update(['status' => 'suspended']);
        $this->get($url)->assertNotFound();
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active']);
        DB::table('branches')->where('id', $branch)->update(['archived_at' => now()]);
        $this->get($url)->assertNotFound();
        DB::table('branches')->where('id', $branch)->update(['archived_at' => null]);

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()->subMinute()]);
        $this->get($url)->assertOk()->assertSee('JOB-1001')->assertDontSee('৳');

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M13']])]);
        $this->get($url)->assertNotFound();
    }

    public function test_a_wrong_address_shows_nothing_and_repeated_tries_are_limited(): void
    {
        $this->get('/track/short')->assertNotFound();
        for ($try = 0; $try < 60; $try++) {
            $this->get(route('track.show', Str::random(JobTracking::TOKEN_LENGTH)))->assertNotFound();
        }
        $this->get(route('track.show', Str::random(JobTracking::TOKEN_LENGTH)))->assertTooManyRequests();
    }

    private function share(int $job): string
    {
        $this->post(route('jobs.tracking.store', $job))->assertSessionHasNoErrors()->assertSessionHas('tracking.link');

        return session('tracking.link');
    }

    private function signOut(): void
    {
        $this->app['auth']->logout();
        $this->flushSession();
    }

    private function pay(int $invoice, string $amount): void
    {
        $this->post(route('invoices.receive', $invoice), ['amount' => $amount, 'method' => 'cash', 'idempotency_key' => Str::uuid()->toString()])
            ->assertSessionHasNoErrors();
    }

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
            'branch_limit' => 2, 'staff_limit' => 10, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(90),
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

    private function service(int $tenant, string $code, string $price, string $unit): int
    {
        $category = DB::table('service_categories')->where('tenant_id', $tenant)->value('id') ?? DB::table('service_categories')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'PRINT', 'name_bn' => 'প্রিন্ট', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);

        return DB::table('services')->insertGetId([
            'tenant_id' => $tenant, 'category_id' => $category, 'code' => $code, 'name_bn' => $code, 'name_en' => $code,
            'unit' => $unit, 'base_price' => $price, 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function customer(int $tenant, string $name, ?string $phone = null): int
    {
        return DB::table('customers')->insertGetId(['tenant_id' => $tenant, 'name' => $name, 'phone' => $phone, 'created_at' => now(), 'updated_at' => now()]);
    }

    /** @return array{service_id: int, quantity: string, quoted_price: string} */
    private function line(int $service, string $quantity, string $price): array
    {
        return ['service_id' => $service, 'quantity' => $quantity, 'quoted_price' => $price];
    }

    /**
     * @param  list<array{service_id: int, quantity: string, quoted_price: string}>  $items
     * @param  array<string, mixed>  $overrides
     */
    private function createJob(int $branch, array $items, array $overrides = []): int
    {
        $this->post(route('jobs.store'), [
            'branch_id' => $branch, 'submission' => Str::uuid()->toString(), 'priority' => 'normal', 'items' => $items, ...$overrides,
        ])->assertSessionHasNoErrors()->assertRedirect();

        return (int) DB::table('service_jobs')->max('id');
    }
}
