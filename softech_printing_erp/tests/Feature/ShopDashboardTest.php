<?php

namespace Tests\Feature;

use App\Models\User;
use App\ShopDashboard;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class ShopDashboardTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_the_dashboard_shows_today_sales_money_due_waiting_jobs_and_recent_jobs(): void
    {
        [$owner, $tenant, $branch] = $this->shop('dash-figures');
        $jobs = array_map(fn (): int => $this->createJob($tenant, $branch), range(1, 7));
        $today = $this->invoice($jobs[0]);
        $older = $this->invoice($jobs[1]);
        DB::table('invoices')->where('id', $older)->update(['issued_at' => now()->subDays(2)]);
        DB::table('service_jobs')->where('id', $jobs[1])->update(['status' => 'delivered']);
        DB::table('service_jobs')->where('id', $jobs[2])->update(['status' => 'cancelled']);
        $this->post(route('invoices.receive', $today), $this->payment('20.00'))->assertSessionHasNoErrors();
        $receipt = DB::table('payments')->where('direction', 'receipt')->value('id');
        $this->post(route('invoices.refund.post', [$today, $receipt]), ['amount' => '5.00', 'idempotency_key' => Str::uuid()->toString()])
            ->assertSessionHasNoErrors();

        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('today.salesToday', '57.09')
            ->where('today.receivedToday', '15.00')
            ->where('today.due', '99.18')
            ->where('today.waitingJobs', 5)
            ->where('shopMenu.urls.newJob', route('jobs.create'))
            ->has('recentJobs', ShopDashboard::RECENT_JOBS)
            ->where('recentJobs.0.id', $jobs[6])
            ->where('recentJobs.0.url', route('jobs.show', $jobs[6]))
            ->where('recentJobs.0.status', 'received')
            ->where('recentJobs.0.more', 0)
            ->where('recentJobs.0.customer', null));
    }

    public function test_money_received_today_counts_old_bills_and_only_today(): void
    {
        [, $tenant, $branch] = $this->shop('dash-received');
        $invoice = $this->invoice($this->createJob($tenant, $branch));
        $this->post(route('invoices.receive', $invoice), $this->payment('7.00'))->assertSessionHasNoErrors();
        DB::table('payments')->update(['paid_at' => now()->subDays(2)]);
        DB::table('invoices')->update(['issued_at' => now()->subDays(2)]);
        $this->post(route('invoices.receive', $invoice), $this->payment('12.50'))->assertSessionHasNoErrors();

        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('today.salesToday', '0.00')->where('today.receivedToday', '12.50')->where('today.due', '37.59'));
    }

    public function test_other_shops_and_other_branches_never_change_the_figures(): void
    {
        [$owner, $tenant, $branch] = $this->shop('dash-scope');
        $job = $this->createJob($tenant, $branch);
        $this->invoice($job);
        $second = $this->branch($tenant);
        $this->withSession(['workspace_branch' => $second]);
        $secondJob = $this->createJob($tenant, $second);
        $this->invoice($secondJob);
        $this->invoice($this->createJob($tenant, $second));

        [, $otherTenant, $otherBranch] = $this->shop('dash-other');
        $this->invoice($this->createJob($otherTenant, $otherBranch));

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->get(route('dashboard'))
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('today.salesToday', '57.09')->where('today.due', '57.09')->where('today.waitingJobs', 1)->has('recentJobs', 1));
        $this->withSession(['workspace_branch' => $second])->get(route('dashboard'))
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('today.salesToday', '114.18')->where('today.due', '114.18')->where('today.waitingJobs', 2)->has('recentJobs', 2));
    }

    public function test_each_figure_follows_the_role_and_the_module_of_the_viewer(): void
    {
        [$owner, $tenant, $branch] = $this->shop('dash-roles');
        $this->invoice($this->createJob($tenant, $branch));

        $cashier = $this->worker($tenant, $branch, 'cashier');
        $this->actingAs($cashier)->withSession(['workspace_branch' => $branch])->get(route('dashboard'))
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('today.salesToday', '57.09')->where('today.due', '57.09')->where('today.waitingJobs', null)
                ->where('recentJobs', [])->where('shopMenu.urls.newJob', null));

        $operator = $this->worker($tenant, $branch, 'operator');
        $this->actingAs($operator)->withSession(['workspace_branch' => $branch])->get(route('dashboard'))
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('today.salesToday', null)->where('today.receivedToday', null)->where('today.due', null)->where('today.waitingJobs', 1)->has('recentJobs', 1));

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M13']])]);
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->get(route('dashboard'))
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('today.salesToday', '57.09')->where('today.waitingJobs', null)->where('recentJobs', []));

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M03']])]);
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('today', null)->where('recentJobs', []));
    }

    public function test_the_dashboard_uses_the_same_number_of_queries_for_one_job_or_many(): void
    {
        [$owner, $tenant, $branch] = $this->shop('dash-queries');
        $this->invoice($this->createJob($tenant, $branch));
        $count = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->get(route('dashboard'))->assertOk();
            $queries = count(DB::getQueryLog());
            DB::disableQueryLog();

            return $queries;
        };
        $one = $count();

        foreach (range(1, 8) as $unused) {
            $this->invoice($this->createJob($tenant, $branch));
        }

        $this->assertSame($one, $count());
    }

    private function invoice(int $job): int
    {
        $this->post(route('invoices.post', $job))->assertSessionHasNoErrors();

        return (int) DB::table('invoices')->where('service_job_id', $job)->value('id');
    }

    /** @return array{amount: string, method: string, reference: ?string, idempotency_key: string} */
    private function payment(string $amount): array
    {
        return ['amount' => $amount, 'method' => 'cash', 'reference' => null, 'idempotency_key' => Str::uuid()->toString()];
    }

    private function worker(int $tenant, int $branch, string $role): User
    {
        $worker = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $worker->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($worker, $tenant, $role);

        return $worker;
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
            'branch_limit' => 2, 'staff_limit' => 5, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(3),
            'terms_snapshot' => json_encode(['modules' => $modules]), 'created_at' => now(), 'updated_at' => now(),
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

    private function createJob(int $tenant, int $branch): int
    {
        $service = DB::table('services')->where('tenant_id', $tenant)->value('id') ?? $this->catalogService($tenant);
        $this->withSession(['workspace_branch' => $branch])->post(route('jobs.store'), [
            'branch_id' => $branch, 'submission' => Str::uuid()->toString(), 'priority' => 'normal',
            'items' => [['service_id' => $service, 'quantity' => '1.25', 'quoted_price' => '45.67']],
        ])->assertSessionHasNoErrors()->assertRedirect();

        return (int) DB::table('service_jobs')->where('tenant_id', $tenant)->max('id');
    }

    private function catalogService(int $tenant): int
    {
        $category = DB::table('service_categories')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'PRINT', 'name_bn' => 'প্রিন্ট', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);

        return DB::table('services')->insertGetId([
            'tenant_id' => $tenant, 'category_id' => $category, 'code' => 'COPY', 'name_bn' => 'প্রিন্ট কপি', 'name_en' => 'Printing',
            'unit' => 'hour', 'base_price' => '45.67', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }
}
