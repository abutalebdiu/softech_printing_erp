<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use App\TransferCounter;
use App\UploadMalwareScanner;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Inertia\Testing\AssertableInertia;
use RuntimeException;
use Tests\TestCase;

class PrintOrderTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Storage::set('transfer', Storage::fake('transfer-orders-'.getmypid(), ['throw' => true]));
        // Noon in Dhaka, so that a test that travels a few hours stays on the same day unless it means to leave it.
        $this->travelTo(CarbonImmutable::parse('2026-12-28 12:00', 'Asia/Dhaka'));
        $scanner = $this->mock(UploadMalwareScanner::class);
        $scanner->shouldReceive('available')->andReturn(true);
        $scanner->shouldReceive('scan')->andReturn(true);
    }

    public function test_a_counter_only_takes_files_until_a_manager_switches_it_to_print_orders(): void
    {
        [$owner, $tenant, $branch] = $this->shop('orders-mode');
        $counter = $this->makeCounter($owner, $tenant, $branch);
        $this->assertSame('file', DB::table('upload_counters')->value('mode'));

        $this->becomeGuest();
        $this->send($counter)->assertSessionHasNoErrors();
        $this->assertDatabaseCount('queue_tokens', 0);
        $this->get($counter['url'])->assertInertia(fn (AssertableInertia $page) => $page->where('ticket', null));

        $mode = route('transfer.counters.mode', $counter['id']);
        $this->actingAs($this->member($tenant, $branch, 'operator'))->withSession(['workspace_branch' => $branch])
            ->post($mode, ['mode' => 'print'])->assertForbidden();
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->post($mode, ['mode' => 'auto'])->assertSessionHasErrors('mode');
        $this->post($mode, ['mode' => 'print'])->assertRedirect(route('transfer.studio'))->assertSessionHasNoErrors();
        $this->assertDatabaseHas('audit_logs', ['event_code' => 'transfer.counter_mode_changed']);
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('counters.list.0.mode', 'print')->where('counters.ordersUrl', route('orders.index')));

        $this->becomeGuest();
        $this->send($counter, [$this->png(), $this->pdf()], ['customer_name' => 'রহিম উদ্দিন', 'customer_mobile' => '01712345678'])
            ->assertRedirect($counter['url'])->assertSessionHasNoErrors();
        $this->get($counter['url'])->assertInertia(fn (AssertableInertia $page) => $page
            ->where('ticket.number', 1)->where('ticket.files', 2)->has('ticket.at'));
        // Shown once: a reload does not show the next person the last person's number.
        $this->get($counter['url'])->assertInertia(fn (AssertableInertia $page) => $page->where('ticket', null));

        $this->assertDatabaseHas('queue_tokens', ['token_no' => 1, 'customer_name' => 'রহিম উদ্দিন', 'customer_mobile' => '+8801712345678', 'state' => 'new']);
        $jobs = DB::table('print_jobs')->orderBy('id')->get();
        $this->assertSame([1, 1], $jobs->pluck('copies')->map(fn (mixed $copies): int => (int) $copies)->all());
        $this->assertSame([true, false], $jobs->map(fn (object $job): bool => json_decode($job->settings, true)['colour'])->all());
        $this->assertSame(['waiting', 'waiting'], $jobs->pluck('state')->all());
    }

    public function test_the_customer_chooses_colour_and_copies_for_each_file(): void
    {
        [$owner, $tenant, $branch] = $this->shop('orders-choices');
        $plain = $this->makeCounter($owner, $tenant, $branch, 'কাউন্টার ১');
        $counter = $this->printCounter($owner, $tenant, $branch, 'কাউন্টার ২');
        $this->becomeGuest();
        $this->get($plain['url'])->assertInertia(fn (AssertableInertia $page) => $page->where('orders', false));
        $this->get($counter['url'])->assertInertia(fn (AssertableInertia $page) => $page->where('orders', true));

        // The picture in black and white and the document in colour: the other way round from what the shop assumes.
        $this->send($counter, [$this->png(), $this->pdf()], ['print' => [['colour' => '0', 'copies' => '3'], ['colour' => '1', 'copies' => '50']]])
            ->assertSessionHasNoErrors();
        $jobs = DB::table('print_jobs')->orderBy('id')->get();
        $this->assertSame([3, 50], $jobs->pluck('copies')->map(fn (mixed $copies): int => (int) $copies)->all());
        $this->assertSame([false, true], $jobs->map(fn (object $job): bool => json_decode($job->settings, true)['colour'])->all());

        // A counter that only takes files asks nothing of them and keeps no order.
        $this->send($plain, null, ['print' => [['colour' => '1', 'copies' => '999']]])->assertSessionHasNoErrors();
        $this->assertDatabaseCount('queue_tokens', 1);
    }

    public function test_choices_that_make_no_sense_or_do_not_match_the_files_save_nothing(): void
    {
        [$owner, $tenant, $branch] = $this->shop('orders-bad-choices');
        $counter = $this->printCounter($owner, $tenant, $branch);
        $this->becomeGuest();
        $one = ['colour' => '1', 'copies' => '1'];

        foreach ([
            'print' => [$one, $one],
            'print.0.copies' => [['colour' => '1', 'copies' => '100']],
            'print.0.colour' => [['colour' => 'red', 'copies' => '1']],
        ] as $field => $print) {
            $this->send($counter, null, ['print' => $print])->assertSessionHasErrors($field);
        }
        $this->send($counter, null, ['print' => [['colour' => '1', 'copies' => '0']]])->assertSessionHasErrors('print.0.copies');
        $this->assertDatabaseCount('files', 0);
        $this->assertDatabaseCount('queue_tokens', 0);
    }

    public function test_numbers_run_through_the_branch_and_start_again_each_day(): void
    {
        [$owner, $tenant, $branch] = $this->shop('orders-numbers');
        $second = $this->branch($tenant, 'b2');
        $one = $this->printCounter($owner, $tenant, $branch, 'কাউন্টার ১');
        $two = $this->printCounter($owner, $tenant, $branch, 'কাউন্টার ২');
        $other = $this->printCounter($owner, $tenant, $second, 'অন্য কাউন্টার');
        $this->becomeGuest();

        $batch = str_repeat('a', 32);
        $this->send($one, null, ['batch' => $batch]);
        $this->send($two)->assertSessionHasNoErrors();
        $this->send($other)->assertSessionHasNoErrors();
        // The same send again is the same order, and is shown its number again.
        $this->send($one, null, ['batch' => $batch])->assertSessionHasNoErrors();
        $this->get($one['url'])->assertInertia(fn (AssertableInertia $page) => $page->where('ticket.number', 1));

        $numbers = fn (int $of): array => DB::table('queue_tokens')->where('branch_id', $of)->orderBy('id')->pluck('token_no')
            ->map(fn (mixed $number): int => (int) $number)->all();
        $this->assertSame([1, 2], $numbers($branch));
        $this->assertSame([1], $numbers($second));
        $this->assertDatabaseCount('print_jobs', 3);

        $this->travelTo(CarbonImmutable::parse('2026-12-29 09:00', 'Asia/Dhaka'));
        $this->send($this->today($one))->assertSessionHasNoErrors();
        $this->assertSame([1, 2, 1], $numbers($branch));
    }

    public function test_a_shop_without_printer_management_has_no_print_orders(): void
    {
        [$owner, $tenant, $branch] = $this->shop('orders-no-module', ['M11']);
        $counter = $this->makeCounter($owner, $tenant, $branch);

        $this->post(route('transfer.counters.mode', $counter['id']), ['mode' => 'print'])->assertSessionHasErrors('mode');
        $this->get(route('orders.index'))->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.printOrders', null));
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page->where('counters.ordersUrl', null));

        // A counter left on print orders by a plan that had them only takes files.
        DB::table('upload_counters')->update(['mode' => 'print']);
        $this->becomeGuest();
        $this->send($counter)->assertSessionHasNoErrors();
        $this->assertDatabaseCount('files', 1);
        $this->assertDatabaseCount('queue_tokens', 0);
    }

    public function test_staff_open_an_order_print_it_and_hand_it_over(): void
    {
        [$owner, $tenant, $branch] = $this->shop('orders-print');
        $counter = $this->printCounter($owner, $tenant, $branch);
        $this->becomeGuest();
        $this->send($counter, [$this->png(), $this->pdf()]);
        $order = (int) DB::table('queue_tokens')->value('id');
        [$picture, $document] = DB::table('print_jobs')->orderBy('id')->pluck('id')->map(fn (mixed $id): int => (int) $id)->all();
        $operator = $this->member($tenant, $branch, 'operator');

        $this->actingAs($operator)->withSession(['workspace_branch' => $branch]);
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.printOrders', route('orders.index')));
        $this->get(route('orders.index', ['order' => $order]))->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertInertia(fn (AssertableInertia $page) => $page->component('PrintOrders')
                ->where('tab', 'open')->where('newest', $order)
                ->where('tabs.0.count', 1)->where('tabs.1.count', 1)->where('tabs.3.count', 0)
                ->where('orders.data.0.number', 1)->where('orders.data.0.files', 2)->where('orders.data.0.counter', 'কাউন্টার ১')
                ->where('order.jobs.0.kind', 'image')->where('order.jobs.0.colour', true)->where('order.jobs.0.printed', false)
                ->where('order.jobs.1.kind', 'pdf')->where('order.jobs.1.colour', false)->has('order.jobs.1.previewUrl'));

        $this->post(route('orders.done', $order))->assertSessionHasErrors(['order' => __('orders.nothing_printed', [], 'bn')]);
        $this->post(route('orders.start', $order))->assertRedirect(route('orders.index', ['tab' => 'open', 'order' => $order]));
        $this->assertSame('printing', $this->state($order));

        $this->post(route('orders.printed', $order), $this->printedAs([$picture], ['copies' => 4, 'colour' => true]))->assertSessionHasNoErrors();
        $this->assertSame('printing', $this->state($order));
        $this->post(route('orders.printed', $order), $this->printedAs([$document], ['copies' => 2, 'range' => '1-2,4', 'pages' => 3], 2, 'Legal'));
        $this->assertSame('ready', $this->state($order));
        $job = DB::table('print_jobs')->find($document);
        $this->assertSame([2, 'printed'], [(int) $job->copies, $job->state]);
        $this->assertEquals(['colour' => false, 'sides' => 2, 'paper' => 'Legal', 'range' => '1-2,4', 'pages' => 3], json_decode($job->settings, true));

        $this->post(route('orders.done', ['order' => $order, 'tab' => 'ready']))->assertRedirect(route('orders.index', ['tab' => 'ready']));
        $this->assertSame('done', $this->state($order));
        $this->assertNotNull(DB::table('queue_tokens')->value('completed_at'));
        $this->assertDatabaseHas('audit_logs', ['event_code' => 'print.order_done', 'user_id' => $operator->id]);
        // Printing again after it is handed over leaves it handed over.
        $this->post(route('orders.printed', $order), $this->printedAs([$picture]))->assertSessionHasNoErrors();
        $this->assertSame('done', $this->state($order));
        $this->get(route('orders.index', ['tab' => 'done']))->assertInertia(fn (AssertableInertia $page) => $page->has('orders.data', 1));
        $this->get(route('orders.index'))->assertInertia(fn (AssertableInertia $page) => $page->has('orders.data', 0));
    }

    public function test_orders_are_kept_to_their_own_shop_branch_and_roles(): void
    {
        [$owner, $tenant, $branch] = $this->shop('orders-own');
        $second = $this->branch($tenant, 'b2');
        $counter = $this->printCounter($owner, $tenant, $branch);
        $this->becomeGuest();
        $this->send($counter);
        $this->send($counter);
        [$order, $next] = DB::table('queue_tokens')->orderBy('id')->pluck('id')->map(fn (mixed $id): int => (int) $id)->all();
        $job = (int) DB::table('print_jobs')->where('queue_token_id', $next)->value('id');
        [$stranger, , $elsewhere] = $this->shop('orders-other');

        foreach ([[$this->member($tenant, $second, 'operator'), $second], [$stranger, $elsewhere]] as [$user, $selected]) {
            $this->actingAs($user)->withSession(['workspace_branch' => $selected]);
            $this->get(route('orders.index'))->assertInertia(fn (AssertableInertia $page) => $page->has('orders.data', 0));
            $this->get(route('orders.index', ['order' => $order]))->assertNotFound();
            $this->post(route('orders.start', $order))->assertNotFound();
            $this->post(route('orders.printed', $order), $this->printedAs([$job]))->assertNotFound();
            $this->post(route('orders.done', $order))->assertNotFound();
        }

        $this->actingAs($this->member($tenant, $branch, 'cashier'))->withSession(['workspace_branch' => $branch]);
        $this->get(route('orders.index'))->assertForbidden();
        $this->post(route('orders.done', $order))->assertForbidden();

        // A job of another order cannot be marked through this one.
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->post(route('orders.printed', $order), $this->printedAs([$job]))->assertNotFound();
        $this->assertSame(['new', 'new'], DB::table('queue_tokens')->pluck('state')->all());
        $this->assertSame(['waiting', 'waiting'], DB::table('print_jobs')->pluck('state')->all());
    }

    public function test_print_settings_that_make_no_sense_are_refused(): void
    {
        [$owner, $tenant, $branch] = $this->shop('orders-settings');
        $counter = $this->printCounter($owner, $tenant, $branch);
        $this->becomeGuest();
        $this->send($counter);
        $order = (int) DB::table('queue_tokens')->value('id');
        $job = (int) DB::table('print_jobs')->value('id');
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $url = route('orders.printed', $order);

        foreach ([['copies' => 0], ['copies' => 100], ['range' => 'abc'], ['range' => '1-'], ['pages' => 0]] as $wrong) {
            $this->post($url, $this->printedAs([$job], $wrong))->assertSessionHasErrors('jobs.0.'.array_key_first($wrong));
        }
        $this->post($url, $this->printedAs([$job], [], 3))->assertSessionHasErrors('sides');
        $this->post($url, $this->printedAs([$job], [], 1, 'A5'))->assertSessionHasErrors('paper');
        $this->post($url, ['sides' => 1, 'paper' => 'A4', 'jobs' => []])->assertSessionHasErrors('jobs');
        $this->assertSame('waiting', DB::table('print_jobs')->value('state'));
        $this->assertSame('new', $this->state($order));
    }

    public function test_the_order_outlives_its_files(): void
    {
        [$owner, $tenant, $branch] = $this->shop('orders-expiry');
        $counter = $this->printCounter($owner, $tenant, $branch);
        $this->becomeGuest();
        $this->send($counter, null, ['customer_mobile' => '01712345678']);
        $order = (int) DB::table('queue_tokens')->value('id');

        $this->travel(25)->hours();
        $this->artisan('transfers:prune')->assertSuccessful();

        $this->assertDatabaseCount('files', 0);
        $this->assertNull(DB::table('print_jobs')->value('file_id'));
        $this->assertDatabaseHas('queue_tokens', ['id' => $order, 'customer_name' => 'করিম', 'customer_mobile' => '+8801712345678']);
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->get(route('orders.index', ['order' => $order]))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('orders.data', 1)->where('order.jobs.0.name', null)->where('order.jobs.0.previewUrl', null));
    }

    public function test_the_order_list_asks_the_same_number_of_questions_for_one_order_as_for_many(): void
    {
        [$owner, $tenant, $branch] = $this->shop('orders-queries');
        $counter = $this->printCounter($owner, $tenant, $branch);
        $this->becomeGuest();
        $this->send($counter, [$this->png(), $this->pdf()]);
        $count = function (int $order) use ($owner, $branch): int {
            $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->get(route('orders.index', ['order' => $order]))->assertOk();
            DB::disableQueryLog();
            $queries = collect(DB::getQueryLog())->filter(fn (array $query): bool => preg_match('/queue_tokens|print_jobs|files|upload_counters/', $query['query']) === 1);
            $this->becomeGuest();

            return $queries->count();
        };

        $one = $count((int) DB::table('queue_tokens')->value('id'));
        foreach (range(1, 4) as $ignored) {
            $this->send($counter, [$this->png(), $this->pdf()]);
        }

        $this->assertSame($one, $count((int) DB::table('queue_tokens')->max('id')));
    }

    public function test_the_migration_is_not_rolled_back_while_there_are_orders(): void
    {
        [$owner, $tenant, $branch] = $this->shop('orders-rollback');
        $counter = $this->printCounter($owner, $tenant, $branch);
        $this->becomeGuest();
        $this->send($counter);
        $migration = require database_path('migrations/2026_12_28_135944_create_print_order_tables.php');

        $this->expectException(RuntimeException::class);
        $migration->down();
    }

    /** @param list<string> $modules @return array{User, int, int} */
    private function shop(string $slug, array $modules = ['M11', 'M14']): array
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
            'branch_limit' => 2, 'staff_limit' => 9, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(10),
            'terms_snapshot' => json_encode(['modules' => $modules]), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return [$owner, $tenant, $branch];
    }

    private function branch(int $tenant, string $code): int
    {
        return DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => $code, 'name_bn' => 'অন্য শাখা', 'status' => 'active',
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function member(int $tenant, int $branch, string $role): User
    {
        $user = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $user->id, 'all_branches' => false, 'status' => 'active',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);

        return $user;
    }

    /** Leaves the owner signed in at that branch. @return array{id: int, url: string, code: string} */
    private function makeCounter(User $owner, int $tenant, int $branch, string $name = 'কাউন্টার ১'): array
    {
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->post(route('transfer.counters.store'), ['name' => $name])
            ->assertRedirect(route('transfer.studio'))->assertSessionHasNoErrors();
        $counter = DB::table('upload_counters')->where('tenant_id', $tenant)->where('branch_id', $branch)->where('name', $name)->first();

        return ['id' => (int) $counter->id, 'url' => TransferCounter::url($counter), 'code' => TransferCounter::code($counter)];
    }

    /** @return array{id: int, url: string, code: string} */
    private function printCounter(User $owner, int $tenant, int $branch, string $name = 'কাউন্টার ১'): array
    {
        $counter = $this->makeCounter($owner, $tenant, $branch, $name);
        $this->post(route('transfer.counters.mode', $counter['id']), ['mode' => 'print'])->assertSessionHasNoErrors();

        return $counter;
    }

    /** The counter with the code of the day it is now. @param array{id: int, url: string, code: string} $counter */
    private function today(array $counter): array
    {
        return [...$counter, 'code' => TransferCounter::code(DB::table('upload_counters')->find($counter['id']))];
    }

    private function state(int $order): string
    {
        return DB::table('queue_tokens')->where('id', $order)->value('state');
    }

    /**
     * @param  list<int>  $jobs
     * @param  array<string, mixed>  $settings
     * @return array<string, mixed>
     */
    private function printedAs(array $jobs, array $settings = [], int $sides = 1, string $paper = 'A4'): array
    {
        return [
            'sides' => $sides,
            'paper' => $paper,
            'jobs' => array_map(fn (int $id): array => ['id' => $id, 'colour' => false, 'copies' => 1, 'range' => null, 'pages' => 1, ...$settings], $jobs),
        ];
    }

    private function becomeGuest(): void
    {
        Auth::logout();
        session()->flush();
    }

    /**
     * @param  array{id: int, url: string, code: string}  $counter
     * @param  list<UploadedFile>|null  $documents
     * @param  array<string, mixed>  $extra
     */
    private function send(array $counter, ?array $documents = null, array $extra = []): TestResponse
    {
        return $this->post($counter['url'], [
            'upload_code' => $counter['code'], 'batch' => bin2hex(random_bytes(16)), 'customer_name' => 'করিম',
            'documents' => $documents ?? [$this->png()], ...$extra,
        ]);
    }

    private function png(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('ছবি.png', base64_decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=',
            true,
        ));
    }

    private function pdf(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('আবেদন.pdf', "%PDF-1.4\n%%EOF\n");
    }
}
