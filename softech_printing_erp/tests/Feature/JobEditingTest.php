<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use RuntimeException;
use Tests\TestCase;

/** Day-to-day job work: correcting a job before it is billed, giving a reason to cancel, and seeing what is late. */
class JobEditingTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        // Midday in Dhaka, so that "today" does not change in the middle of a test.
        $this->travelTo(Carbon::parse('2026-12-27 06:00:00', 'UTC'));
    }

    public function test_a_job_is_corrected_before_billing_keeping_the_agreed_price_and_writing_down_the_change(): void
    {
        [$owner, $tenant, $branch] = $this->shop('edit-job');
        $operator = $this->member($tenant, $branch, 'operator');
        $copy = $this->service($tenant, 'COPY', '10.00', 'page');
        $banner = $this->service($tenant, 'BANNER', '50.00', 'hour');
        $lamination = $this->service($tenant, 'LAM', '20.00', 'page');
        $customer = $this->customer($tenant, 'Synthetic Customer');
        $job = $this->createJob($branch, [$this->line($copy, '2', '10.00'), $this->line($banner, '1.5', '50.00')], ['due_at' => '2026-12-28T17:00']);
        // The catalogue price changes after the job was taken.
        DB::table('services')->where('id', $copy)->update(['base_price' => '12.00']);
        $url = route('jobs.update', $job);
        // The price of a line can be changed for this job; the shop's own price stays as it was.
        $input = ['version' => 1, 'priority' => 'urgent', 'due_at' => '2026-12-29T11:30', 'notes' => 'Matte paper', 'customer_id' => $customer,
            'items' => [$this->line($copy, '৫', '১১'), $this->line($lamination, '3', '19.50')]];

        $this->actingAs($operator)->get(route('jobs.edit', $job))->assertOk()->assertInertia(fn (AssertableInertia $page) => $page->component('JobCreate')
            ->where('job.version', 1)->where('job.due_at', '2026-12-28T17:00')->where('job.lines.0.service.price', '10.00')
            ->where('job.lines.0.quantity', '2')->where('job.lines.1.quantity', '1.5')->where('storeUrl', $url));
        $this->put($url, [...$input, 'items' => [$this->line($copy, '5', '')]])->assertSessionHasErrors('items.0.quoted_price');
        $this->put($url, [...$input, 'items' => [$this->line($copy, '1.5', '10.00')]])->assertSessionHasErrors('items.0.quantity');
        $this->put($url, [...$input, 'items' => []])->assertSessionHasErrors('items');
        $this->put($url, [...$input, 'version' => 2])->assertSessionHasErrors('job');
        $this->assertDatabaseHas('service_jobs', ['id' => $job, 'version' => 1, 'priority' => 'normal', 'notes' => null]);
        $this->assertDatabaseCount('job_items', 2);

        $this->put($url, $input)->assertSessionHasNoErrors()->assertRedirect(route('jobs.show', $job));
        $this->assertDatabaseHas('service_jobs', ['id' => $job, 'version' => 2, 'priority' => 'urgent', 'notes' => 'Matte paper',
            'customer_id' => $customer, 'due_at' => '2026-12-29 05:30:00', 'status' => 'received']);
        $lines = DB::table('job_items')->where('service_job_id', $job)->orderBy('id')->get();
        $this->assertSame([[$copy, '11.00', '5.000'], [$lamination, '19.50', '3.000']],
            $lines->map(fn (object $line): array => [(int) $line->service_id, number_format((float) $line->unit_price, 2, '.', ''), number_format((float) $line->quantity, 3, '.', '')])->all());
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'job.updated')->count());
        $this->assertDatabaseHas('services', ['id' => $lamination, 'base_price' => '20.00']);

        $this->get(route('jobs.show', $job))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('subtotal', '113.50')
            ->where('history.0.changes.items.0.price.from', '10.00')->where('history.0.changes.items.0.price.to', '11.00')
            ->missing('history.0.changes.items.1.price')->where('version', 2)->where('editUrl', route('jobs.edit', $job))
            ->where('history.0.from', 'received')->where('history.0.to', 'received')->where('history.0.actor', $operator->name)
            ->where('history.0.changes.items.0.from', '2.000')->where('history.0.changes.items.0.to', '5.000')
            ->where('history.0.changes.items.1.from', null)->where('history.0.changes.items.1.to', '3.000')
            ->where('history.0.changes.items.2.from', '1.500')->where('history.0.changes.items.2.to', null)
            ->where('history.0.changes.customer.from', null)->where('history.0.changes.customer.to', 'Synthetic Customer')
            ->where('history.0.changes.priority.to', 'urgent')->where('history.0.changes.due.to', '2026-12-29T05:30:00+00:00')
            ->where('history.0.changes.notes', true)->where('history.1.changes', null));

        // Saving the same thing again changes nothing and writes nothing.
        $this->put($url, [...$input, 'version' => 2])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('service_jobs', ['id' => $job, 'version' => 2]);
        $this->assertSame(2, DB::table('job_status_logs')->where('service_job_id', $job)->count());
    }

    public function test_a_billed_delivered_or_cancelled_job_cannot_be_changed_and_a_voided_bill_opens_it_again(): void
    {
        [$owner, $tenant, $branch] = $this->shop('locked-job');
        $copy = $this->service($tenant, 'COPY', '10.00', 'page');
        $banner = $this->service($tenant, 'BANNER', '50.00', 'hour');
        $job = $this->createJob($branch, [$this->line($copy, '2', '10.00'), $this->line($banner, '1', '50.00')]);
        $input = ['version' => 1, 'priority' => 'normal', 'items' => [$this->line($copy, '4', '10.00')]];
        $this->post(route('invoices.post', $job))->assertSessionHasNoErrors();
        $invoice = DB::table('invoices')->value('id');

        $this->get(route('jobs.edit', $job))->assertRedirect(route('jobs.show', $job))->assertSessionHasErrors('status');
        $this->put(route('jobs.update', $job), $input)->assertSessionHasErrors('job');
        $this->get(route('jobs.show', $job))->assertInertia(fn (AssertableInertia $page) => $page->where('editUrl', null)->where('billedOpen', true));

        $this->post(route('invoices.void.post', $invoice), ['reason' => 'Wrong quantity'])->assertSessionHasNoErrors();
        // The banner line was on the voided bill; taking it off the job keeps the bill's own copy.
        $this->put(route('jobs.update', $job), $input)->assertSessionHasNoErrors();
        $this->assertDatabaseCount('job_items', 1);
        $this->assertSame(2, DB::table('invoice_items')->where('invoice_id', $invoice)->count());
        $this->assertSame(1, DB::table('invoice_items')->where('invoice_id', $invoice)->whereNull('job_item_id')->count());
        $this->get(route('invoices.show', $invoice))->assertOk()->assertInertia(fn (AssertableInertia $page) => $page->has('items', 2)->where('total', '70.00'));

        foreach (['delivered', 'cancelled'] as $status) {
            DB::table('service_jobs')->where('id', $job)->update(['status' => $status]);
            $this->put(route('jobs.update', $job), [...$input, 'version' => 2])->assertSessionHasErrors('job');
            $this->get(route('jobs.edit', $job))->assertRedirect(route('jobs.show', $job));
        }
    }

    public function test_only_the_selected_branch_of_the_shop_reaches_a_job(): void
    {
        [$owner, $tenant, $branch] = $this->shop('edit-scope');
        $copy = $this->service($tenant, 'COPY', '10.00', 'page');
        $job = $this->createJob($branch, [$this->line($copy, '1', '10.00')]);
        $input = ['version' => 1, 'priority' => 'urgent', 'items' => [$this->line($copy, '1', '10.00')]];
        $other = DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);

        $this->withSession(['workspace_branch' => $other])->get(route('jobs.edit', $job))->assertNotFound();
        $this->put(route('jobs.update', $job), $input)->assertNotFound();
        [$stranger, , $elsewhere] = $this->shop('edit-scope-other');
        $this->actingAs($stranger)->withSession(['workspace_branch' => $elsewhere])->put(route('jobs.update', $job), $input)->assertNotFound();
        $this->assertDatabaseHas('service_jobs', ['id' => $job, 'priority' => 'normal', 'version' => 1]);
    }

    public function test_cancelling_a_job_needs_a_reason(): void
    {
        [, $tenant, $branch] = $this->shop('cancel-reason');
        $job = $this->createJob($branch, [$this->line($this->service($tenant, 'COPY', '10.00', 'page'), '1', '10.00')]);
        $url = route('jobs.status', $job);

        $this->post($url, ['status' => 'cancelled', 'version' => 1])->assertSessionHasErrors('note');
        $this->post($url, ['status' => 'cancelled', 'version' => 1, 'note' => '   '])->assertSessionHasErrors('note');
        $this->assertDatabaseHas('service_jobs', ['id' => $job, 'status' => 'received']);
        $this->post($url, ['status' => 'cancelled', 'version' => 1, 'note' => 'Customer changed their mind'])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('job_status_logs', ['service_job_id' => $job, 'to_status' => 'cancelled', 'note' => 'Customer changed their mind']);
    }

    public function test_a_bill_is_not_issued_for_a_total_the_person_did_not_see(): void
    {
        [, $tenant, $branch] = $this->shop('seen-total');
        $copy = $this->service($tenant, 'COPY', '10.00', 'page');
        $job = $this->createJob($branch, [$this->line($copy, '2', '10.00')]);
        $this->put(route('jobs.update', $job), ['version' => 1, 'priority' => 'normal', 'items' => [$this->line($copy, '3', '10.00')]])->assertSessionHasNoErrors();

        $this->post(route('invoices.post', $job), ['expected_total' => '20.00'])->assertSessionHasErrors('invoice')
            ->assertRedirect(route('invoices.preview', $job));
        $this->assertDatabaseCount('invoices', 0);
        $this->post(route('invoices.post', $job), ['expected_total' => '30.00'])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('invoices', ['service_job_id' => $job, 'total' => '30.00']);
    }

    public function test_the_board_lists_open_work_by_deadline_and_marks_what_is_late(): void
    {
        [, $tenant, $branch] = $this->shop('board-order');
        $copy = $this->service($tenant, 'COPY', '10.00', 'page');
        $items = [$this->line($copy, '1', '10.00')];
        $none = $this->createJob($branch, $items);
        $later = $this->createJob($branch, $items, ['due_at' => '2027-01-05T10:00']);
        $late = $this->createJob($branch, $items, ['due_at' => '2026-12-20T10:00']);
        $soon = $this->createJob($branch, $items, ['due_at' => '2026-12-28T10:00']);

        $this->get(route('jobs.board'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('columns.0.jobs.data.0.id', $late)->where('columns.0.jobs.data.0.overdue', true)
            ->where('columns.0.jobs.data.1.id', $soon)->where('columns.0.jobs.data.1.overdue', false)
            ->where('columns.0.jobs.data.2.id', $later)->where('columns.0.jobs.data.3.id', $none));
        $this->get(route('jobs.show', $late))->assertInertia(fn (AssertableInertia $page) => $page->where('job.overdue', true));

        DB::table('service_jobs')->whereIn('id', [$none, $late])->update(['status' => 'delivered']);
        $this->get(route('jobs.board'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('columns.3.jobs.data.0.id', $late)->where('columns.3.jobs.data.1.id', $none)->where('columns.3.jobs.data.0.overdue', false));
    }

    public function test_a_masked_search_takes_only_the_four_digits_that_are_shown(): void
    {
        [, $tenant] = $this->shop('masked-search');
        $this->customer($tenant, 'রহিমা বেগম', '+8801712340045');

        $find = fn (string $term): int => count($this->postJson(route('invoices.counter.lookup'), ['type' => 'customer', 'term' => $term])->assertOk()->json('entries'));
        $this->assertSame(1, $find('বেগম'));
        $this->assertSame(1, $find('0045'));
        $this->assertSame(1, $find('০০৪৫'));
        $this->assertSame(1, $find('01712340045'));
        // A longer ending would give away the hidden digits one by one.
        $this->assertSame(0, $find('40045'));
        $this->assertSame(0, $find('045'));
        // Someone who sees whole numbers may search by any ending.
        $this->assertSame(1, count($this->postJson(route('jobs.lookup'), ['type' => 'customer', 'term' => '340045'])->assertOk()->json('entries')));
    }

    public function test_the_migration_will_not_go_back_over_recorded_changes(): void
    {
        [, $tenant, $branch] = $this->shop('edit-rollback');
        $copy = $this->service($tenant, 'COPY', '10.00', 'page');
        $job = $this->createJob($branch, [$this->line($copy, '1', '10.00')]);
        $this->put(route('jobs.update', $job), ['version' => 1, 'priority' => 'urgent', 'items' => [$this->line($copy, '1', '10.00')]])->assertSessionHasNoErrors();

        try {
            (require database_path('migrations/2026_12_27_085458_add_changes_to_job_status_logs_table.php'))->down();
            $this->fail('The migration rolled back over recorded changes.');
        } catch (RuntimeException $refused) {
            // A database error is a RuntimeException too, so only the message proves that the guard stopped it.
            $this->assertStringStartsWith('Jobs have been edited.', $refused->getMessage());
        }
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
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(3),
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
