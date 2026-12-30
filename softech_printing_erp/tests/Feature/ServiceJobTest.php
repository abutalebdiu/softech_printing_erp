<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class ServiceJobTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_job_workflow_requires_a_selected_branch_and_m12(): void
    {
        $url = route('jobs.index');
        $this->get($url)->assertRedirect(route('login'));
        [, $tenant, $branch] = $this->shop('jobs-access', ['M10']);
        $this->get($url)->assertNotFound();
        $this->withSession(['workspace_branch' => $branch])->get($url)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.jobs', null));
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M12']])]);
        $this->get($url)->assertOk()->assertHeader('Cache-Control', 'no-store, private');
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.jobs', $url));
        $this->get(route('jobs.create'))->assertInertia(fn (AssertableInertia $page) => $page->where('branchId', $branch));
    }

    public function test_jobs_capture_exact_catalog_snapshots_and_retries_return_the_original_job(): void
    {
        [, $tenant, $branch] = $this->shop('jobs-snapshots');
        $this->withSession(['workspace_branch' => $branch]);
        $service = $this->service($tenant, '45.67');
        $customer = $this->customer($tenant);
        $input = $this->draft($branch, $service, [
            'customer_id' => $customer, 'notes' => 'Private job note', 'priority' => 'urgent', 'due_at' => '2027-01-15T18:30',
            'items' => [['service_id' => $service, 'quantity' => '১.২৫', 'quoted_price' => '45.67']],
        ]);
        $this->post(route('jobs.store'), $input)->assertSessionHasNoErrors()->assertRedirect();
        $job = DB::table('service_jobs')->first();
        $url = route('jobs.show', $job->id);
        $this->post(route('jobs.store'), $input)->assertRedirect($url);
        $this->assertDatabaseCount('service_jobs', 1);
        $this->assertDatabaseCount('job_items', 1);
        $this->assertDatabaseCount('job_status_logs', 1);
        $this->assertDatabaseHas('service_jobs', ['id' => $job->id, 'branch_id' => $branch, 'due_at' => '2027-01-15 12:30:00', 'version' => 1]);
        $this->assertDatabaseHas('job_items', ['service_job_id' => $job->id, 'unit_price' => '45.67', 'quantity' => '1.250']);

        DB::table('services')->where('id', $service)->update(['name_en' => 'Renamed', 'base_price' => '99.00', 'active' => false]);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->where('job.customer', 'Synthetic customer')->where('job.status', 'received')->where('job.priority', 'urgent')
            ->where('items.0.name_en', 'Print copy')->where('items.0.price', '45.67')->where('subtotal', '57.09')
            ->where('history.0.from', null)->where('history.0.to', 'received')->missing('job.public_ref'));
        $this->get(route('jobs.index', ['customer' => $customer]))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('jobs.data.0.number', $job->job_no)->where('customer.name', 'Synthetic customer'));
        $this->assertStringNotContainsString('Private job note', DB::table('audit_logs')->where('event_code', 'job.created')->value('changes'));
    }

    public function test_unavailable_services_bad_figures_and_wrong_branch_do_not_create_jobs(): void
    {
        [, $tenant, $branch] = $this->shop('jobs-validation');
        $service = $this->service($tenant);
        $this->withSession(['workspace_branch' => $branch]);
        $draft = $this->draft($branch, $service);
        $wrong = [...$draft, 'branch_id' => $branch + 1];
        $this->from(route('jobs.create'))->post(route('jobs.store'), $wrong)->assertSessionHasErrors('branch_id')->assertSessionMissing('_old_input');
        $this->post(route('jobs.store'), [...$draft, 'items' => [
            ['service_id' => $service, 'quantity' => '1', 'quoted_price' => '-5'],
        ]])->assertSessionHasErrors('items.0.quoted_price');
        $this->post(route('jobs.store'), [...$draft, 'items' => [
            ['service_id' => $service, 'quantity' => '0.000', 'quoted_price' => '10.00'],
        ]])->assertSessionHasErrors('items.0.quantity');
        DB::table('service_categories')->where('tenant_id', $tenant)->update(['active' => false]);
        $this->post(route('jobs.store'), $draft)->assertSessionHasErrors('items.0.service_id');
        $this->postJson(route('jobs.lookup'), ['type' => 'service', 'term' => 'PRINT'])->assertOk()->assertJsonCount(0, 'entries');
        $this->assertDatabaseCount('service_jobs', 0);
        $this->assertDatabaseCount('job_items', 0);
        $this->assertDatabaseCount('job_status_logs', 0);
    }

    public function test_the_services_ready_to_be_picked_are_the_ones_the_shop_takes_most(): void
    {
        [, $tenant, $branch] = $this->shop('jobs-ready', ['M12', 'M13']);
        $copy = $this->service($tenant);
        $binding = DB::table('service_categories')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'binding', 'name_bn' => 'বাইন্ডিং', 'active' => true, 'sort_order' => 90, 'created_at' => now(), 'updated_at' => now(),
        ]);
        [$soft, $hard] = array_map(fn (array $service) => DB::table('services')->insertGetId([
            'tenant_id' => $tenant, 'category_id' => $binding, 'code' => $service[0], 'name_bn' => $service[1],
            'unit' => 'item', 'base_price' => '50.00', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]), [['SOFT', 'সফট বাইন্ডিং'], ['HARD', 'হার্ড বাইন্ডিং']]);
        $this->withSession(['workspace_branch' => $branch]);
        $ready = fn (): array => array_column($this->postJson(route('jobs.lookup'), ['type' => 'service', 'term' => ''])->assertOk()->json('entries'), 'id');

        // With nothing taken yet: the order of the categories, then the name.
        $this->assertSame([$copy, $soft, $hard], $ready());
        $this->post(route('jobs.store'), $this->draft($branch, $hard))->assertSessionHasNoErrors();
        $this->assertSame([$hard, $copy, $soft], $ready());
        // What has been billed counts before what has only been taken as a job.
        $this->post(route('invoices.counter.post'), [
            'branch_id' => $branch, 'submission' => Str::uuid()->toString(),
            'items' => [['service_id' => $soft, 'quantity' => '1', 'quoted_price' => '50.00', 'quoted_unit' => 'item']],
        ])->assertSessionHasNoErrors();
        $this->assertSame([$soft, $hard, $copy], $ready());
        $this->get(route('jobs.create'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('catalog.entries.0.id', $soft)->where('catalog.entries.0.category', 'binding'));
    }

    public function test_status_transitions_are_ordered_versioned_idempotent_and_permission_scoped(): void
    {
        [$owner, $tenant, $branch] = $this->shop('jobs-status');
        $service = $this->service($tenant);
        $this->withSession(['workspace_branch' => $branch])->post(route('jobs.store'), $this->draft($branch, $service))->assertSessionHasNoErrors();
        $id = DB::table('service_jobs')->value('id');
        $page = route('jobs.show', $id);
        $url = route('jobs.status', $id);
        $this->from($page)->post($url, ['status' => 'ready', 'version' => 1])->assertSessionHasErrors('status');
        $operator = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $operator->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($operator, $tenant, 'operator');
        $this->actingAs($operator)->get($page)->assertInertia(fn (AssertableInertia $view) => $view->where('allowed', ['processing']));
        $this->post($url, ['status' => 'cancelled', 'version' => 1])->assertForbidden();
        $this->post($url, ['status' => 'processing', 'version' => 1, 'note' => 'Print started'])->assertRedirect($page);
        $this->post($url, ['status' => 'processing', 'version' => 1])->assertRedirect($page);
        $this->post($url, ['status' => 'ready', 'version' => 1])->assertSessionHasErrors('status');
        $this->post($url, ['status' => 'ready', 'version' => 2])->assertRedirect($page);
        $this->post($url, ['status' => 'delivered', 'version' => 3])->assertRedirect($page);
        $this->actingAs($owner)->post($url, ['status' => 'cancelled', 'version' => 4])->assertSessionHasErrors('status');
        $this->assertDatabaseCount('job_status_logs', 4);
        $this->assertNotNull(DB::table('service_jobs')->value('completed_at'));
        $this->get($page)->assertInertia(fn (AssertableInertia $view) => $view->where('allowed', [])->where('version', 4)
            ->where('history.0.to', 'delivered')->where('history.2.note', 'Print started'));
    }

    public function test_jobs_cannot_leak_between_branches_or_tenants_and_the_database_rejects_cross_tenant_links(): void
    {
        [, $tenant, $branch] = $this->shop('jobs-first');
        $service = $this->service($tenant);
        $customer = $this->customer($tenant);
        $this->withSession(['workspace_branch' => $branch])->post(route('jobs.store'), $this->draft($branch, $service))->assertSessionHasNoErrors();
        $id = DB::table('service_jobs')->value('id');
        $branch2 = DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $branch2])->get(route('jobs.index'))->assertInertia(fn (AssertableInertia $page) => $page->has('jobs.data', 0));
        $this->get(route('jobs.show', $id))->assertNotFound();
        $this->post(route('jobs.status', $id), ['status' => 'processing', 'version' => 1])->assertNotFound();
        [, $otherTenant, $otherBranch] = $this->shop('jobs-second');
        $this->withSession(['workspace_branch' => $otherBranch])->get(route('jobs.show', $id))->assertNotFound();
        $this->get(route('jobs.create', ['customer' => $customer]))->assertNotFound();
        $this->post(route('jobs.store'), $this->draft($otherBranch, $service))->assertSessionHasErrors('items.0.service_id');
        $this->expectException(QueryException::class);
        DB::table('job_status_logs')->insert(['tenant_id' => $otherTenant, 'service_job_id' => $id, 'to_status' => 'ready', 'created_at' => now()]);
    }

    public function test_new_jobs_get_short_numbers_counted_separately_for_each_shop(): void
    {
        [, $tenant, $branch] = $this->shop('jobs-numbers');
        $service = $this->service($tenant);
        DB::table('service_jobs')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'job_no' => 'JOB-6CDF93EA5EC17F1C9AE5', 'public_ref' => hash('sha256', 'older'),
            'source' => 'counter', 'status' => 'received', 'priority' => 'normal', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $numbers = fn (int $shop): array => DB::table('service_jobs')->where('tenant_id', $shop)->orderBy('id')->pluck('job_no')->all();
        $this->withSession(['workspace_branch' => $branch]);

        $first = $this->draft($branch, $service);
        $this->post(route('jobs.store'), $first)->assertSessionHasNoErrors();
        $this->post(route('jobs.store'), $first)->assertSessionHasNoErrors();
        $this->post(route('jobs.store'), [...$this->draft($branch, $service), 'items' => [['service_id' => $service + 999, 'quantity' => '1', 'quoted_price' => '10.00']]])
            ->assertSessionHasErrors('items.0.service_id');
        $this->post(route('jobs.store'), $this->draft($branch, $service))->assertSessionHasNoErrors();
        $this->assertSame(['JOB-6CDF93EA5EC17F1C9AE5', 'JOB-1001', 'JOB-1002'], $numbers($tenant));

        $second = DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $second])->post(route('jobs.store'), $this->draft($second, $service))->assertSessionHasNoErrors();
        $this->assertSame('JOB-1003', DB::table('service_jobs')->where('branch_id', $second)->value('job_no'));
        $this->assertSame(1003, DB::table('service_job_sequences')->where('tenant_id', $tenant)->value('last_serial'));

        [, $other, $otherBranch] = $this->shop('jobs-numbers-other');
        $this->withSession(['workspace_branch' => $otherBranch])->post(route('jobs.store'), $this->draft($otherBranch, $this->service($other)))->assertSessionHasNoErrors();
        $this->assertSame(['JOB-1001'], $numbers($other));
        $this->assertSame(1003, DB::table('service_job_sequences')->where('tenant_id', $tenant)->value('last_serial'));
    }

    public function test_the_job_directory_reads_jobs_in_two_queries_a_page_and_a_count_as_the_list_grows(): void
    {
        [, $tenant, $branch] = $this->shop('jobs-query');
        $service = $this->service($tenant);
        $this->withSession(['workspace_branch' => $branch])->post(route('jobs.store'), $this->draft($branch, $service))->assertSessionHasNoErrors();
        $count = function (): int {
            DB::enableQueryLog();
            DB::flushQueryLog();
            $this->get(route('jobs.index'))->assertOk();
            $queries = collect(DB::getQueryLog())->filter(fn (array $record): bool => str_contains($record['query'], 'service_jobs'));
            DB::disableQueryLog();

            return $queries->count();
        };
        $this->assertSame(2, $count());
        for ($i = 0; $i < 28; $i++) {
            DB::table('service_jobs')->insert([
                'tenant_id' => $tenant, 'branch_id' => $branch, 'job_no' => 'SYNTH-'.$i, 'public_ref' => hash('sha256', (string) $i),
                'source' => 'counter', 'status' => 'received', 'priority' => 'normal', 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        $this->assertSame(2, $count());
        $this->get(route('jobs.index'))->assertInertia(fn (AssertableInertia $page) => $page->has('jobs.data', 25)->where('jobs.total', 29));
    }

    public function test_work_that_is_not_billed_or_not_paid_leaves_the_shop_only_after_a_confirmation(): void
    {
        [, $tenant, $branch] = $this->shop('jobs-billing', ['M12', 'M13']);
        $service = $this->service($tenant);
        $this->withSession(['workspace_branch' => $branch]);
        $unbilled = $this->readyJob($branch, $service);
        $page = route('jobs.show', $unbilled);
        $this->get($page)->assertInertia(fn (AssertableInertia $view) => $view->where('job.payment', ['state' => 'unbilled', 'amount' => '10.00']));
        $this->get(route('jobs.board'))->assertInertia(fn (AssertableInertia $view) => $view->where('columns.2.jobs.data.0.payment.state', 'unbilled'));

        $deliver = ['status' => 'delivered', 'version' => 3];
        $this->from($page)->post(route('jobs.status', $unbilled), $deliver)->assertSessionHasErrors(['status' => __('jobs.delivery_unpaid.unbilled', [], 'bn')]);
        $this->assertDatabaseHas('service_jobs', ['id' => $unbilled, 'status' => 'ready', 'version' => 3]);
        $this->post(route('jobs.status', $unbilled), [...$deliver, 'confirm_unpaid' => true])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('service_jobs', ['id' => $unbilled, 'status' => 'delivered']);
        $record = DB::table('audit_logs')->where('event_code', 'job.status_changed')->where('subject_ref', (string) $unbilled)->orderByDesc('id')->value('changes');
        $this->assertSame(['unbilled', '10.00'], [json_decode($record, true)['unpaid'], json_decode($record, true)['amount']]);

        $this->get(route('jobs.index', ['billing' => 'unbilled']))->assertInertia(fn (AssertableInertia $view) => $view->has('jobs.data', 1)
            ->where('jobs.data.0.id', $unbilled)->where('filters.6.status', 'unbilled')->where('filters.6.selected', true)->where('filters.0.selected', false));

        $due = $this->readyJob($branch, $service);
        $this->post(route('invoices.post', $due))->assertSessionHasNoErrors();
        $invoice = DB::table('invoices')->where('service_job_id', $due)->value('id');
        $receive = fn (string $amount) => $this->post(route('invoices.receive', $invoice),
            ['amount' => $amount, 'method' => 'cash', 'reference' => null, 'idempotency_key' => Str::uuid()->toString()])->assertSessionHasNoErrors();
        $receive('4');
        $this->get(route('jobs.show', $due))->assertInertia(fn (AssertableInertia $view) => $view->where('job.payment', ['state' => 'due', 'amount' => '6.00']));
        $this->from(route('jobs.board'))->post(route('jobs.board.status', $due), $deliver)
            ->assertSessionHasErrors(['status' => __('jobs.delivery_unpaid.due', [], 'bn')]);
        $receive('6');
        $this->get(route('jobs.show', $due))->assertInertia(fn (AssertableInertia $view) => $view->where('job.payment.state', 'paid'));
        $this->post(route('jobs.board.status', $due), $deliver)->assertSessionHasNoErrors();
        $this->assertDatabaseHas('service_jobs', ['id' => $due, 'status' => 'delivered']);
    }

    public function test_a_shop_without_sales_hands_work_over_without_questions_about_money(): void
    {
        [, $tenant, $branch] = $this->shop('jobs-no-sales');
        $service = $this->service($tenant);
        $this->withSession(['workspace_branch' => $branch]);
        $job = $this->readyJob($branch, $service);

        $this->get(route('jobs.show', $job))->assertInertia(fn (AssertableInertia $view) => $view->where('job.payment', null));
        $this->get(route('jobs.index', ['billing' => 'unbilled']))->assertInertia(fn (AssertableInertia $view) => $view->has('jobs.data', 1)->has('filters', 6));
        $this->post(route('jobs.status', $job), ['status' => 'delivered', 'version' => 3])->assertSessionHasNoErrors();
    }

    public function test_the_money_of_the_board_is_read_once_for_any_number_of_cards(): void
    {
        [, $tenant, $branch] = $this->shop('jobs-board-money', ['M12', 'M13']);
        $service = $this->service($tenant);
        $this->withSession(['workspace_branch' => $branch]);
        $count = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->get(route('jobs.board'))->assertOk();
            DB::disableQueryLog();

            return count(DB::getQueryLog());
        };
        $this->post(route('invoices.post', $this->readyJob($branch, $service)))->assertSessionHasNoErrors();
        $this->readyJob($branch, $service);
        $few = $count();
        foreach (range(1, 4) as $ignored) {
            $this->readyJob($branch, $service);
        }

        $this->assertSame($few, $count());
    }

    private function readyJob(int $branch, int $service): int
    {
        $this->post(route('jobs.store'), $this->draft($branch, $service))->assertSessionHasNoErrors();
        $id = (int) DB::table('service_jobs')->max('id');
        $this->post(route('jobs.status', $id), ['status' => 'processing', 'version' => 1])->assertSessionHasNoErrors();
        $this->post(route('jobs.status', $id), ['status' => 'ready', 'version' => 2])->assertSessionHasNoErrors();

        return $id;
    }

    /** @return array{User, int, int} */
    private function shop(string $slug, array $modules = ['M12']): array
    {
        $owner = User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertRedirect();
        $tenant = DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = DB::table('branches')->where('tenant_id', $tenant)->value('id');
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00', 'term_days' => 30,
            'branch_limit' => 2, 'staff_limit' => 2, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(3),
            'terms_snapshot' => json_encode(['modules' => $modules]), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return [$owner, $tenant, $branch];
    }

    private function service(int $tenant, string $price = '10.00'): int
    {
        $category = DB::table('service_categories')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'PRINT', 'name_bn' => 'প্রিন্ট', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);

        return DB::table('services')->insertGetId([
            'tenant_id' => $tenant, 'category_id' => $category, 'code' => 'COPY', 'name_bn' => 'প্রিন্ট কপি', 'name_en' => 'Print copy',
            'unit' => 'hour', 'base_price' => $price, 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function customer(int $tenant): int
    {
        return DB::table('customers')->insertGetId(['tenant_id' => $tenant, 'name' => 'Synthetic customer', 'created_at' => now(), 'updated_at' => now()]);
    }

    private function draft(int $branch, int $service, array $overrides = []): array
    {
        return [
            'branch_id' => $branch, 'submission' => Str::uuid()->toString(), 'priority' => 'normal',
            'items' => [['service_id' => $service, 'quantity' => '1', 'quoted_price' => '10.00']],
            ...$overrides,
        ];
    }
}
