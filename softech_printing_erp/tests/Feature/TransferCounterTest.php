<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use App\TransferCounter;
use App\UploadMalwareScanner;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Inertia\Testing\AssertableInertia;
use Mockery\MockInterface;
use Tests\TestCase;

class TransferCounterTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Storage::set('transfer', Storage::fake('transfer-counter-'.getmypid(), ['throw' => true]));
        // Noon in Dhaka, so that a test that travels a few hours stays on the same day unless it means to leave it.
        $this->travelTo(CarbonImmutable::parse('2026-12-28 12:00', 'Asia/Dhaka'));
    }

    public function test_a_customer_sends_files_with_todays_code_and_staff_see_who_sent_them(): void
    {
        $this->scanner();
        [$owner, $tenant, $branch] = $this->shop('counter-happy');
        $counter = $this->makeCounter($owner, $tenant, $branch);

        $row = DB::table('upload_counters')->first();
        $token = basename($counter['url']);
        $this->assertSame(url('/receive/counter/'.$token), $counter['url']);
        $this->assertSame(hash('sha256', $token), $row->token_hash);
        $this->assertStringNotContainsString($token, $row->token_encrypted);
        $this->assertMatchesRegularExpression('/\A[0-9]{6}\z/', $counter['code']);
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('counter.state', 'on')->where('counter.url', $counter['url'])->where('counter.code', $counter['code'])
            ->where('counter.canManage', true)->where('counter.received', 0)->where('counter.localOnly', true));

        $this->becomeGuest();
        $this->get($counter['url'])->assertOk()->assertHeader('Referrer-Policy', 'no-referrer')->assertHeader('Cache-Control', 'no-store, private')
            ->assertSessionMissing('_previous.url')
            ->assertInertia(fn (AssertableInertia $page) => $page->component('TransferUpload', shouldExist: false)
                ->where('counter', true)->where('remaining', 5)->where('available', true)->where('action', $counter['url'])
                ->where('shop.name_bn', 'পরীক্ষার দোকান')->missing('code')->missing('files'));

        $batch = bin2hex(random_bytes(16));
        $payload = [
            'upload_code' => $this->banglaDigits($counter['code']), 'batch' => $batch,
            'customer_name' => "  রহিম\u{202E}\n  উদ্দিন ", 'documents' => [$this->png(), $this->pdf()],
        ];
        $this->post($counter['url'], $payload)->assertRedirect($counter['url'])->assertSessionHasNoErrors();
        // A repeated send of the same batch saves nothing twice.
        $this->post($counter['url'], $payload)->assertRedirect($counter['url'])->assertSessionHasNoErrors();
        $this->get($counter['url'])->assertInertia(fn (AssertableInertia $page) => $page->where('received', true)->missing('files'));

        $inbox = DB::table('upload_sessions')->sole();
        $this->assertSame(['counter', '2026-12-28', $tenant, $branch], [$inbox->state, substr($inbox->counter_date, 0, 10), (int) $inbox->tenant_id, (int) $inbox->branch_id]);
        $this->assertDatabaseCount('files', 2);
        $file = DB::table('files')->where('mime', 'image/png')->first();
        $this->assertSame('রহিম উদ্দিন', json_decode($file->metadata, true)['customer']);
        $received = DB::table('audit_logs')->where('event_code', 'transfer.received')->sole();
        $this->assertTrue(json_decode($received->changes, true)['counter']);
        $this->assertStringNotContainsString('রহিম', $received->changes);

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('files.data', 2)->where('files.data.0.counter', true)->where('files.data.0.sender', 'রহিম উদ্দিন')
            ->where('counter.received', 2)->has('sessions', 0));
        $this->get(route('transfer.download', $file->id))->assertDownload();

        // A temporary link is still listed and its files carry no counter mark.
        $this->post(route('transfer.issue'))->assertSessionHas('transfer.link');
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page->has('sessions', 1));
    }

    public function test_only_todays_code_is_taken_and_it_changes_at_dhaka_midnight_or_when_staff_change_it(): void
    {
        $this->scanner();
        $this->travelTo(CarbonImmutable::parse('2026-12-28 23:58', 'Asia/Dhaka'));
        [$owner, $tenant, $branch] = $this->shop('counter-code');
        $counter = $this->makeCounter($owner, $tenant, $branch);
        $this->becomeGuest();

        $this->send($counter['url'], '12345')->assertSessionHasErrors(['upload_code' => __('transfer.code', [], 'bn')]);
        $this->send($counter['url'], $this->wrong($counter['code']))->assertSessionHasErrors(['upload_code' => __('transfer.wrong_code', [], 'bn')])
            ->assertSessionMissing('_old_input.upload_code');
        $this->assertDatabaseCount('upload_sessions', 0);
        $this->send($counter['url'], $counter['code'])->assertSessionHasNoErrors();

        $this->travelTo(CarbonImmutable::parse('2026-12-29 00:02', 'Asia/Dhaka'));
        $today = $this->codeOf($tenant, $branch);
        $this->assertNotSame($counter['code'], $today);
        $this->send($counter['url'], $counter['code'])->assertSessionHasErrors(['upload_code' => __('transfer.wrong_code', [], 'bn')]);
        $this->send($counter['url'], $today)->assertSessionHasNoErrors();

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])
            ->post(route('transfer.counter.code'))->assertRedirect(route('transfer.studio'));
        $changed = $this->codeOf($tenant, $branch);
        $this->assertNotSame($today, $changed);
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'transfer.counter_code_changed')->count());
        $this->becomeGuest();
        $this->send($counter['url'], $today)->assertSessionHasErrors('upload_code');
        $this->send($counter['url'], $changed)->assertSessionHasNoErrors();
        $this->assertDatabaseCount('files', 3);
    }

    public function test_one_sender_is_stopped_after_eight_wrong_codes_in_a_quarter_hour_and_twenty_in_a_day(): void
    {
        $this->scanner();
        [$owner, $tenant, $branch] = $this->shop('counter-guess');
        $counter = $this->makeCounter($owner, $tenant, $branch);
        $this->becomeGuest();
        $wrong = $this->wrong($counter['code']);
        $locked = ['upload_code' => __('transfer.code_locked', [], 'bn')];
        $refused = ['upload_code' => __('transfer.wrong_code', [], 'bn')];
        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.1']);

        for ($i = 0; $i < 7; $i++) {
            $this->send($counter['url'], $wrong)->assertSessionHasErrors($refused);
        }
        // A right code is not counted against the sender.
        $this->send($counter['url'], $counter['code'])->assertSessionHasNoErrors();
        $this->send($counter['url'], $wrong)->assertSessionHasErrors($refused);
        $this->send($counter['url'], $counter['code'])->assertSessionHasErrors($locked);
        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.2'])->send($counter['url'], $counter['code'])->assertSessionHasNoErrors();

        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.1']);
        $this->travel(16)->minutes();
        for ($i = 0; $i < 8; $i++) {
            $this->send($counter['url'], $wrong)->assertSessionHasErrors($refused);
        }
        $this->travel(16)->minutes();
        for ($i = 0; $i < 4; $i++) {
            $this->send($counter['url'], $wrong)->assertSessionHasErrors($refused);
        }
        $this->send($counter['url'], $counter['code'])->assertSessionHasErrors($locked);
        $this->travel(16)->minutes();
        $this->send($counter['url'], $counter['code'])->assertSessionHasErrors($locked);
        $this->assertDatabaseCount('files', 2);
    }

    public function test_wrong_codes_from_many_senders_pause_the_code_until_it_is_changed(): void
    {
        $this->scanner();
        [$owner, $tenant, $branch] = $this->shop('counter-many');
        $counter = $this->makeCounter($owner, $tenant, $branch);
        $this->becomeGuest();
        $wrong = $this->wrong($counter['code']);

        for ($i = 1; $i <= 40; $i++) {
            $this->withServerVariables(['REMOTE_ADDR' => '10.1.0.'.$i])->send($counter['url'], $wrong)
                ->assertSessionHasErrors(['upload_code' => __('transfer.wrong_code', [], 'bn')]);
        }
        $this->withServerVariables(['REMOTE_ADDR' => '10.2.0.1']);
        for ($i = 0; $i < 10; $i++) {
            $this->send($counter['url'], $counter['code'])->assertSessionHasErrors(['upload_code' => __('transfer.code_locked', [], 'bn')]);
        }
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->get(route('transfer.studio'))
            ->assertInertia(fn (AssertableInertia $page) => $page->where('counter.paused', true));

        // A quarter of an hour later the shop's counter is open again by itself.
        $this->travel(16)->minutes();
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page->where('counter.paused', false));

        for ($round = 0; $round < 3; $round++) {
            for ($i = 1; $i <= ($round < 2 ? 40 : 30); $i++) {
                $this->becomeGuest();
                $this->withServerVariables(['REMOTE_ADDR' => "10.3.{$round}.{$i}"])->send($counter['url'], $wrong);
            }
            $this->travel(16)->minutes();
        }
        // 150 wrong tries on one code: it stays shut for the day, until staff make a new one.
        $this->withServerVariables(['REMOTE_ADDR' => '10.2.0.1'])->send($counter['url'], $counter['code'])
            ->assertSessionHasErrors(['upload_code' => __('transfer.code_locked', [], 'bn')]);
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->post(route('transfer.counter.code'))->assertRedirect();
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page->where('counter.paused', false));
        $new = $this->codeOf($tenant, $branch);
        $this->becomeGuest();
        // The sender that was turned away while the code was shut lost none of its own tries.
        $this->send($counter['url'], $new)->assertSessionHasNoErrors();
    }

    public function test_one_address_may_not_post_more_than_twelve_times_a_minute(): void
    {
        $this->scanner();
        [$owner, $tenant, $branch] = $this->shop('counter-flood');
        $counter = $this->makeCounter($owner, $tenant, $branch);
        $this->becomeGuest();

        for ($i = 0; $i < 12; $i++) {
            $this->post($counter['url'])->assertRedirect();
        }
        $this->post($counter['url'])->assertTooManyRequests();
        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.9'])->post($counter['url'])->assertRedirect();
    }

    public function test_a_branch_takes_no_more_than_its_daily_number_of_counter_files(): void
    {
        $scanner = $this->scanner();
        [$owner, $tenant, $branch] = $this->shop('counter-cap');
        $counter = $this->makeCounter($owner, $tenant, $branch);
        $this->becomeGuest();
        $this->send($counter['url'], $counter['code'])->assertSessionHasNoErrors();
        $this->fillInbox(TransferCounter::DAILY_FILES - 2);

        $scanner->shouldReceive('scan')->never();
        $this->send($counter['url'], $counter['code'], [$this->png(), $this->pdf()])
            ->assertSessionHasErrors(['documents' => __('transfer.counter_full', [], 'bn')]);
        $this->get($counter['url'])->assertInertia(fn (AssertableInertia $page) => $page->where('remaining', 1));

        $this->fillInbox(1);
        $this->get($counter['url'])->assertInertia(fn (AssertableInertia $page) => $page->where('remaining', 0)->where('available', false));
        $this->send($counter['url'], $counter['code'])->assertSessionHasErrors('documents');
        $this->assertDatabaseCount('files', TransferCounter::DAILY_FILES);

        // A new day starts a new count.
        $scanner = $this->scanner();
        $this->travel(1)->days();
        $scanner->shouldReceive('scan')->andReturn(true);
        $this->send($counter['url'], $this->codeOf($tenant, $branch))->assertSessionHasNoErrors();
        $this->assertSame(2, DB::table('upload_sessions')->where('state', 'counter')->count());
    }

    public function test_one_address_uses_only_its_share_of_the_day_and_refused_files_are_not_counted(): void
    {
        $scanner = $this->mock(UploadMalwareScanner::class);
        $scanner->shouldReceive('available')->andReturn(true);
        $scanner->shouldReceive('scan')->once()->andReturn(false);
        [$owner, $tenant, $branch] = $this->shop('counter-share');
        $counter = $this->makeCounter($owner, $tenant, $branch);
        $this->becomeGuest();
        $five = fn (): array => [$this->png(), $this->png(), $this->png(), $this->png(), $this->png()];
        $this->send($counter['url'], $counter['code'], $five())->assertSessionHasErrors(['documents' => __('transfer.rejected', [], 'bn')]);

        $scanner = $this->scanner();
        for ($i = 0; $i < 11; $i++) {
            $this->send($counter['url'], $counter['code'], $five())->assertSessionHasNoErrors();
        }
        $this->travel(61)->seconds();
        $this->send($counter['url'], $counter['code'], $five())->assertSessionHasNoErrors();
        $this->send($counter['url'], $counter['code'])->assertSessionHasErrors(['documents' => __('transfer.counter_full', [], 'bn')]);
        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.7'])->send($counter['url'], $counter['code'])->assertSessionHasNoErrors();
        $this->assertDatabaseCount('files', TransferCounter::DAILY_FILES_PER_ADDRESS + 1);
    }

    public function test_a_replaced_or_switched_off_qr_takes_nothing(): void
    {
        $this->scanner();
        [$owner, $tenant, $branch] = $this->shop('counter-replace');
        $old = $this->makeCounter($owner, $tenant, $branch);
        // Asking for a counter again keeps the printed one.
        $this->post(route('transfer.counter.store'))->assertRedirect(route('transfer.studio'));
        $this->assertSame($old['url'], $this->urlOf($tenant, $branch));

        $this->post(route('transfer.counter.replace'))->assertRedirect(route('transfer.studio'));
        $new = ['url' => $this->urlOf($tenant, $branch), 'code' => $this->codeOf($tenant, $branch)];
        $this->assertNotSame($old['url'], $new['url']);
        $this->assertDatabaseCount('upload_counters', 1);
        $this->becomeGuest();
        $this->get($old['url'])->assertGone()->assertInertia(fn (AssertableInertia $page) => $page->where('shop', null)->where('action', null));
        $this->send($old['url'], $new['code'])->assertGone();
        $this->put($old['url'], ['locale' => 'en'])->assertGone();
        $this->put($new['url'], ['locale' => 'en'])->assertRedirect($new['url']);
        $this->send($new['url'], $new['code'])->assertSessionHasNoErrors();

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->post(route('transfer.counter.state'), ['active' => false])->assertRedirect(route('transfer.studio'));
        $this->post(route('transfer.counter.state'), ['active' => false])->assertRedirect(route('transfer.studio'));
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('counter.state', 'off')->where('counter.url', null)->where('counter.code', null));
        $this->get(route('transfer.counter.poster'))->assertRedirect(route('transfer.studio'));
        $this->becomeGuest();
        $this->get($new['url'])->assertGone();
        $this->send($new['url'], $new['code'])->assertGone();

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->post(route('transfer.counter.state'), ['active' => true])->assertRedirect();
        $this->becomeGuest();
        $this->get($new['url'])->assertOk();
        $this->assertDatabaseCount('files', 1);
        foreach (['created', 'replaced', 'off', 'on'] as $event) {
            $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'transfer.counter_'.$event)->where('tenant_id', $tenant)->count(), $event);
        }
    }

    public function test_the_qr_stops_working_when_the_shop_branch_or_plan_is_not_active(): void
    {
        $this->scanner();
        [$owner, $tenant, $branch] = $this->shop('counter-inactive');
        $counter = $this->makeCounter($owner, $tenant, $branch);
        $this->becomeGuest();

        $stops = function (string $table, array $where, array $change, array $restore) use ($counter): void {
            DB::table($table)->where($where)->update($change);
            $this->get($counter['url'])->assertGone();
            $this->send($counter['url'], $counter['code'])->assertGone();
            DB::table($table)->where($where)->update($restore);
            $this->get($counter['url'])->assertOk();
        };
        $stops('tenants', ['id' => $tenant], ['status' => 'suspended'], ['status' => 'active']);
        $stops('branches', ['id' => $branch], ['status' => 'inactive'], ['status' => 'active']);
        $stops('branches', ['id' => $branch], ['archived_at' => now()], ['archived_at' => null]);
        $stops('subscriptions', ['tenant_id' => $tenant], ['ends_at' => now()], ['ends_at' => now()->addDays(3)]);
        $stops('subscriptions', ['tenant_id' => $tenant], ['terms_snapshot' => json_encode(['modules' => ['M06']])], ['terms_snapshot' => json_encode(['modules' => ['M11']])]);
        $this->assertDatabaseCount('files', 0);

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M06']])]);
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        foreach (['store', 'replace', 'state', 'code'] as $action) {
            $this->post(route('transfer.counter.'.$action), ['active' => false])->assertForbidden();
        }
        $this->get(route('transfer.counter.poster'))->assertForbidden();
    }

    public function test_owners_and_managers_manage_the_counter_and_operators_only_use_it(): void
    {
        $this->scanner();
        [$owner, $tenant, $branch] = $this->shop('counter-roles');
        $operator = $this->member($tenant, $branch, 'operator');
        $manager = $this->member($tenant, $branch, 'manager');
        $cashier = $this->member($tenant, $branch, 'cashier');
        $manage = ['store', 'replace', 'state', 'code'];

        foreach ($manage as $action) {
            $this->becomeGuest();
            $this->post(route('transfer.counter.'.$action))->assertRedirect(route('login'));
        }
        $this->get(route('transfer.counter.poster'))->assertRedirect(route('login'));

        $this->actingAs($operator)->withSession(['workspace_branch' => $branch]);
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page->where('counter.state', 'none')->where('counter.canManage', false));
        $this->post(route('transfer.counter.store'))->assertForbidden();
        $this->assertDatabaseCount('upload_counters', 0);

        $this->actingAs($manager)->post(route('transfer.counter.store'))->assertRedirect(route('transfer.studio'));
        $code = $this->codeOf($tenant, $branch);

        $this->actingAs($operator)->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('counter.state', 'on')->where('counter.code', $code)->where('counter.canManage', false));
        $this->get(route('transfer.counter.poster'))->assertOk();
        $this->post(route('transfer.counter.replace'))->assertForbidden();
        $this->post(route('transfer.counter.state'), ['active' => false])->assertForbidden();
        $this->post(route('transfer.counter.code'))->assertRedirect(route('transfer.studio'));
        $this->assertNotSame($code, $this->codeOf($tenant, $branch));

        $this->actingAs($cashier)->get(route('transfer.studio'))->assertForbidden();
        $this->get(route('transfer.counter.poster'))->assertForbidden();
        foreach ($manage as $action) {
            $this->post(route('transfer.counter.'.$action), ['active' => false])->assertForbidden();
        }
        $this->assertSame('active', DB::table('upload_counters')->value('state'));
    }

    public function test_each_branch_and_shop_has_its_own_counter_code_and_files(): void
    {
        $this->scanner();
        [$owner, $tenant, $branch] = $this->shop('counter-mine');
        $first = $this->makeCounter($owner, $tenant, $branch);
        $second = $this->branch($tenant, 'SECOND');
        $this->withSession(['workspace_branch' => $second]);
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page->where('counter.state', 'none'));
        // The other branch has no counter to replace, switch or recode, and cannot reach the first one's.
        $this->post(route('transfer.counter.replace'))->assertNotFound();
        $this->post(route('transfer.counter.state'), ['active' => false])->assertNotFound();
        $this->post(route('transfer.counter.code'))->assertNotFound();
        $other = $this->makeCounter($owner, $tenant, $second);
        $this->assertNotSame($first['url'], $other['url']);

        $this->becomeGuest();
        $this->send($other['url'], $first['code'])->assertSessionHasErrors('upload_code');
        $this->send($first['url'], $first['code'])->assertSessionHasNoErrors();
        $file = DB::table('files')->value('id');

        $this->actingAs($owner)->withSession(['workspace_branch' => $second]);
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page->has('files.data', 0)->where('counter.received', 0));
        $this->get(route('transfer.download', $file))->assertNotFound();

        [$stranger, $strangerTenant, $strangerBranch] = $this->shop('counter-theirs');
        $this->actingAs($stranger)->withSession(['workspace_branch' => $strangerBranch]);
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page->where('counter.state', 'none')->has('files.data', 0));
        $this->get(route('transfer.download', $file))->assertNotFound();
        // A session that names a branch of another shop opens nothing.
        $this->withSession(['workspace_branch' => $branch])->post(route('transfer.counter.replace'))->assertNotFound();
        $this->assertSame($first['url'], $this->urlOf($tenant, $branch));
        $this->assertSame(0, DB::table('upload_counters')->where('tenant_id', $strangerTenant)->count());
    }

    public function test_counter_and_temporary_links_do_not_open_each_other(): void
    {
        $this->scanner();
        [$owner, $tenant, $branch] = $this->shop('counter-cross');
        $counter = $this->makeCounter($owner, $tenant, $branch);
        $this->post(route('transfer.issue'))->assertSessionHas('transfer.link');
        $token = Str::random(48);
        DB::table('upload_sessions')->update(['token_hash' => hash('sha256', $token)]);
        $this->becomeGuest();

        $this->get(route('transfer.public.counter.show', $token))->assertGone();
        $this->post(route('transfer.public.show', basename($counter['url'])))->assertGone();
        $this->send($counter['url'], $counter['code'])->assertSessionHasNoErrors();
        $inbox = DB::table('upload_sessions')->where('state', 'counter')->first();
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->post(route('transfer.revoke', $inbox->id))->assertRedirect();
        $this->assertSame('counter', DB::table('upload_sessions')->where('id', $inbox->id)->value('state'));
    }

    public function test_nothing_is_saved_when_files_cannot_be_checked_or_fail_a_rule(): void
    {
        [$owner, $tenant, $branch] = $this->shop('counter-rules');
        $scanner = $this->mock(UploadMalwareScanner::class);
        $scanner->shouldReceive('available')->andReturn(false);
        $scanner->shouldReceive('scan')->times(2)->andReturn(null, false);
        $counter = $this->makeCounter($owner, $tenant, $branch);
        $this->becomeGuest();

        $this->get($counter['url'])->assertOk()->assertInertia(fn (AssertableInertia $page) => $page->where('available', false));
        $code = $counter['code'];
        $this->send($counter['url'], $code)->assertSessionHasErrors(['documents' => __('transfer.scanner', [], 'bn')]);
        $this->send($counter['url'], $code)->assertSessionHasErrors(['documents' => __('transfer.rejected', [], 'bn')]);
        $this->send($counter['url'], $code, [UploadedFile::fake()->create('sample.svg', 1, 'image/svg+xml')])->assertSessionHasErrors('documents.0');
        $this->send($counter['url'], $code, [UploadedFile::fake()->create('large.pdf', 5121, 'application/pdf')])->assertSessionHasErrors('documents.0');
        $this->send($counter['url'], $code, array_map(fn (): UploadedFile => $this->png(), range(1, 6)))->assertSessionHasErrors('documents');
        $this->send($counter['url'], $code, [])->assertSessionHasErrors('documents');
        $this->send($counter['url'], $code, [$this->png()], ['customer_name' => str_repeat('ক', 41)])
            ->assertSessionHasErrors(['customer_name' => __('transfer.name', ['limit' => 40], 'bn')]);
        $this->send($counter['url'], $code, [$this->png()], ['batch' => 'not-a-batch'])->assertSessionHasErrors('batch');
        $this->assertDatabaseCount('files', 0);
        $this->assertSame([], Storage::disk('transfer')->allFiles());
    }

    public function test_the_poster_has_the_qr_but_never_the_code_and_warns_about_a_local_address(): void
    {
        $this->scanner();
        [$owner, $tenant, $branch] = $this->shop('counter-poster');
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])
            ->get(route('transfer.counter.poster'))->assertRedirect(route('transfer.studio'));
        $counter = $this->makeCounter($owner, $tenant, $branch);

        $this->get(route('transfer.counter.poster'))->assertOk()->assertHeader('Referrer-Policy', 'no-referrer')
            ->assertInertia(fn (AssertableInertia $page) => $page->component('TransferPoster', shouldExist: false)
                ->where('url', $counter['url'])->where('localOnly', true)->where('shop.name_bn', 'পরীক্ষার দোকান')
                ->missing('code')->missing('counter'));
        // The QR carries whatever address the staff are using.
        $path = parse_url($counter['url'], PHP_URL_PATH);
        $this->get('http://192.168.0.20/app/file-transfer/counter/poster')->assertInertia(fn (AssertableInertia $page) => $page
            ->where('url', 'http://192.168.0.20'.$path)->where('localOnly', false));

        foreach (['localhost', 'shop.localhost', '127.0.0.1', '127.1.2.3', '[::1]', '0.0.0.0'] as $host) {
            $this->assertTrue(TransferCounter::localOnly($host), $host);
        }
        foreach (['192.168.0.20', 'example.com', '127.example.com', 'localhost.example.com'] as $host) {
            $this->assertFalse(TransferCounter::localOnly($host), $host);
        }
    }

    public function test_an_ipv6_sender_is_counted_by_its_network_and_names_are_cleaned(): void
    {
        $sender = fn (string $ip): string => TransferCounter::address(Request::create('/', server: ['REMOTE_ADDR' => $ip]));

        $this->assertSame($sender('2001:db8:1:2::1'), $sender('2001:db8:1:2:ffff:ffff:ffff:ffff'));
        $this->assertNotSame($sender('2001:db8:1:2::1'), $sender('2001:db8:1:3::1'));
        $this->assertSame('::ffff:10.0.0.1', $sender('::ffff:10.0.0.1'));
        $this->assertSame('10.0.0.1', $sender('10.0.0.1'));
        // The joiner inside a Bangla word stays; controls and direction marks do not.
        $this->assertSame("র\u{200D}্যাব আলী", TransferCounter::cleanName("\u{202E}র\u{200D}্যাব\t\u{0007}আলী\u{FEFF}"));
    }

    public function test_counter_files_are_removed_after_a_day_and_the_qr_stays(): void
    {
        $this->scanner();
        [$owner, $tenant, $branch] = $this->shop('counter-prune');
        $counter = $this->makeCounter($owner, $tenant, $branch);
        $this->becomeGuest();
        $this->send($counter['url'], $counter['code'])->assertSessionHasNoErrors();
        $key = DB::table('files')->value('storage_key');

        $this->travel(24)->hours();
        $this->travel(2)->hours();
        $this->artisan('transfers:prune')->assertSuccessful();
        $this->assertDatabaseCount('files', 0);
        $this->assertDatabaseCount('upload_sessions', 0);
        $this->assertDatabaseCount('upload_counters', 1);
        Storage::disk('transfer')->assertMissing($key);
        $this->get($counter['url'])->assertOk();
    }

    private function scanner(): MockInterface
    {
        $scanner = $this->mock(UploadMalwareScanner::class);
        $scanner->shouldReceive('available')->andReturn(true);
        $scanner->shouldReceive('scan')->andReturn(true)->byDefault();

        return $scanner;
    }

    /** @return array{User, int, int} */
    private function shop(string $slug): array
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
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(3),
            'terms_snapshot' => json_encode(['modules' => ['M11']]), 'created_at' => now(), 'updated_at' => now(),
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

    /** Leaves the owner signed in at that branch. @return array{url: string, code: string} */
    private function makeCounter(User $owner, int $tenant, int $branch): array
    {
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->post(route('transfer.counter.store'))
            ->assertRedirect(route('transfer.studio'));

        return ['url' => $this->urlOf($tenant, $branch), 'code' => $this->codeOf($tenant, $branch)];
    }

    private function urlOf(int $tenant, int $branch): string
    {
        return TransferCounter::url(TransferCounter::of((object) ['tenant_id' => $tenant, 'branch_id' => $branch]));
    }

    private function codeOf(int $tenant, int $branch): string
    {
        return TransferCounter::code(TransferCounter::of((object) ['tenant_id' => $tenant, 'branch_id' => $branch]));
    }

    private function wrong(string $code): string
    {
        return str_pad((string) ((((int) $code) + 1) % 1_000_000), 6, '0', STR_PAD_LEFT);
    }

    private function becomeGuest(): void
    {
        Auth::logout();
        session()->flush();
    }

    /**
     * @param  list<UploadedFile>|null  $documents
     * @param  array<string, string>  $extra
     */
    private function send(string $url, string $code, ?array $documents = null, array $extra = []): TestResponse
    {
        return $this->post($url, [
            'upload_code' => $code, 'batch' => bin2hex(random_bytes(16)), 'documents' => $documents ?? [$this->png()], ...$extra,
        ]);
    }

    /** Puts more files into today's counter inbox without sending them. */
    private function fillInbox(int $count): void
    {
        $inbox = DB::table('upload_sessions')->where('state', 'counter')->sole();
        for ($i = 0; $i < $count; $i++) {
            DB::table('files')->insert([
                'tenant_id' => $inbox->tenant_id, 'upload_session_id' => $inbox->id, 'storage_key' => 'fixture/'.Str::random(20),
                'original_name' => 'fixture.png', 'mime' => 'image/png', 'size_bytes' => 1, 'sha256' => str_repeat('0', 64),
                'scan_status' => 'clean', 'sensitivity' => 'private', 'expires_at' => now()->addDay(),
                'created_at' => now(), 'updated_at' => now(),
            ]);
        }
    }

    private function banglaDigits(string $digits): string
    {
        return strtr($digits, ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯']);
    }

    private function png(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('পরীক্ষা.png', base64_decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=',
            true,
        ));
    }

    private function pdf(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('sample.pdf', "%PDF-1.4\n%%EOF\n");
    }
}
