<?php

namespace Tests\Feature;

use App\FileTransfers;
use App\Models\User;
use App\TenantRoles;
use App\UploadMalwareScanner;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class FileTransferTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Storage::set('transfer', Storage::fake('transfer-'.getmypid(), ['throw' => true]));
    }

    public function test_shop_access_requires_branch_membership_entitlement_and_an_operator_role(): void
    {
        [$owner, $tenant, $branch] = $this->shop('transfer-access', ['M06']);
        $url = route('transfer.studio');
        $this->get($url)->assertNotFound();
        $this->withSession(['workspace_branch' => $branch])->get($url)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.fileTransfer', null));

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M11']])]);
        $this->mock(UploadMalwareScanner::class)->shouldReceive('available')->andReturn(true);
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.fileTransfer', $url));
        $this->get($url)->assertOk()->assertHeader('Referrer-Policy', 'no-referrer');

        $user = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $user->id, 'all_branches' => false, 'status' => 'active',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, 'cashier');
        $this->actingAs($user)->get($url)->assertForbidden();
        TenantRoles::assign($user, $tenant, 'operator');
        $this->get($url)->assertOk();
        Auth::logout();
        $this->get($url)->assertRedirect(route('login'));
    }

    public function test_no_new_link_is_made_while_files_cannot_be_checked(): void
    {
        [, , $branch] = $this->shop('transfer-scanner-off');
        $this->mock(UploadMalwareScanner::class)->shouldReceive('available')->andReturn(false);

        $this->withSession(['workspace_branch' => $branch])->post(route('transfer.issue'))
            ->assertRedirect(route('transfer.studio'))->assertSessionHasErrors(['scanner' => __('transfer.scanner_down', [], 'bn')])
            ->assertSessionMissing('transfer.link');
        $this->assertDatabaseCount('upload_sessions', 0);
        $this->assertDatabaseMissing('audit_logs', ['event_code' => 'transfer.issued']);
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page->where('available', false)->where('issued', null));
    }

    public function test_the_refreshing_page_does_not_ask_the_scanner_every_time_but_a_new_link_does(): void
    {
        [, , $branch] = $this->shop('transfer-scanner-memory');
        $scanner = $this->mock(UploadMalwareScanner::class);
        $scanner->shouldReceive('available')->times(3)->andReturn(true, false, false);
        $ready = fn (bool $expected) => $this->withSession(['workspace_branch' => $branch])->get(route('transfer.studio'))
            ->assertInertia(fn (AssertableInertia $page) => $page->where('available', $expected));

        $ready(true);
        $ready(true);
        // The scanner has stopped: the page may still say ready for a moment, but no link is made.
        $this->post(route('transfer.issue'))->assertSessionHasErrors('scanner');
        $this->assertDatabaseCount('upload_sessions', 0);
        $this->travel(31)->seconds();
        $ready(false);
    }

    public function test_a_scanner_that_takes_the_connection_but_never_answers_is_given_up_on_quickly(): void
    {
        // The port is open and nothing ever replies, as with a scanner that has stopped working.
        $silent = stream_socket_server('tcp://127.0.0.1:0');
        $this->assertIsResource($silent);
        config(['file-transfer.clamav_port' => (int) substr(strrchr(stream_socket_get_name($silent, false), ':'), 1)]);
        $started = hrtime(true);

        try {
            $this->assertFalse(app(UploadMalwareScanner::class)->available());
            $this->assertLessThan(6, (hrtime(true) - $started) / 1e9);
        } finally {
            fclose($silent);
        }
    }

    public function test_only_the_word_off_switches_scanning_off(): void
    {
        $before = $_SERVER['M11_SCAN'] ?? null;
        try {
            foreach (['off' => false, 'OFF' => false, 'on' => true, 'false' => true, 'no' => true, 'of' => true, '' => true] as $value => $scan) {
                $_SERVER['M11_SCAN'] = $value;
                $this->assertSame($scan, (require config_path('file-transfer.php'))['scan'], "M11_SCAN={$value}");
            }
        } finally {
            if ($before === null) {
                unset($_SERVER['M11_SCAN']);
            } else {
                $_SERVER['M11_SCAN'] = $before;
            }
        }
    }

    public function test_with_scanning_switched_off_files_are_taken_and_marked_until_it_is_on_again(): void
    {
        [$owner, , $branch] = $this->shop('transfer-no-scan');
        // No scanner answers on this port, so anything that still asked one would refuse the file.
        config(['file-transfer.scan' => false, 'file-transfer.clamav_port' => 0]);
        $link = $this->issue($branch);
        $this->becomeGuest();
        $this->get($link['url'])->assertInertia(fn (AssertableInertia $page) => $page->where('available', true));
        $this->upload($link, [$this->png()])->assertSessionHasNoErrors();
        $this->upload($link, [UploadedFile::fake()->create('sample.svg', 1, 'image/svg+xml')])->assertSessionHasErrors('documents.0');
        $this->upload($link, [UploadedFile::fake()->createWithContent('broken.png', "\x89PNG\r\n\x1a\n")])
            ->assertSessionHasErrors(['documents' => __('transfer.image', [], 'bn')]);
        $this->assertSame(['unscanned'], DB::table('files')->pluck('scan_status')->all());
        $download = route('transfer.download', DB::table('files')->value('id'));

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('scanning', false)->where('available', true)->where('files.data.0.unscanned', true));
        $this->get($download)->assertOk();

        config(['file-transfer.scan' => true]);
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('scanning', true)->has('files.data', 0));
        $this->get($download)->assertNotFound();
    }

    public function test_a_received_file_opens_a_new_job_with_its_name_in_the_note(): void
    {
        [$owner, $tenant, $branch] = $this->shop('transfer-job', ['M11', 'M12']);
        $scanner = $this->mock(UploadMalwareScanner::class);
        $scanner->shouldReceive('scan')->andReturn(true);
        $scanner->shouldReceive('available')->andReturn(true);
        $link = $this->issue($branch);
        $this->becomeGuest();
        $this->upload($link, [$this->png()])->assertSessionHasNoErrors();
        $file = DB::table('files')->first();
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $url = route('jobs.create', ['file' => $file->id]);

        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page->where('files.data.0.jobUrl', $url));
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->where('start', ['kind' => 'file', 'notes' => __('jobs.from_file', ['name' => $file->original_name], 'bn')]));
        $this->get(route('jobs.create'))->assertInertia(fn (AssertableInertia $page) => $page->where('start', null));
        $this->assertDatabaseCount('service_jobs', 0);

        // Another branch, a file that has gone and a plan without file transfer give an ordinary empty form.
        $this->withSession(['workspace_branch' => $this->branch($tenant, 'SECOND')])->get($url)
            ->assertInertia(fn (AssertableInertia $page) => $page->where('start', null));
        $this->withSession(['workspace_branch' => $branch]);
        DB::table('files')->where('id', $file->id)->update(['expires_at' => now()->subMinute()]);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page->where('start', null));
        DB::table('files')->where('id', $file->id)->update(['expires_at' => now()->addHour()]);
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M12']])]);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page->where('start', null));

        // Without jobs in the plan there is nothing to open.
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M11']])]);
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page->where('files.data.0.jobUrl', null));
    }

    public function test_link_and_pin_are_hashed_and_the_valid_link_is_not_remembered_in_the_visitor_session(): void
    {
        [, $tenant, $branch] = $this->shop('transfer-link');
        $this->mock(UploadMalwareScanner::class)->shouldReceive('available')->andReturn(true);
        $link = $this->issue($branch);
        $row = DB::table('upload_sessions')->find($link['id']);
        $token = basename(parse_url($link['url'], PHP_URL_PATH));
        $this->assertSame(hash('sha256', $token), $row->token_hash);
        $this->assertTrue(password_verify($link['pin'], $row->pin_hash));
        $this->assertSame($branch, (int) $row->branch_id);
        $this->assertSame($tenant, (int) $row->tenant_id);
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page->where('issued.url', $link['url']));
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page->where('issued', null));

        $this->becomeGuest();
        $this->get($link['url'])->assertOk()->assertHeader('Referrer-Policy', 'no-referrer')->assertSessionMissing('_previous.url')
            ->assertInertia(fn (AssertableInertia $page) => $page->component('TransferUpload', shouldExist: false)
                ->where('remaining', 5)->where('locale', 'bn')->where('available', true));
        $this->put($link['url'], ['locale' => 'en'])->assertRedirect($link['url']);
        $this->withCookie('app_locale', 'en')->get($link['url'])->assertInertia(fn (AssertableInertia $page) => $page->where('locale', 'en'));
        $this->get($link['url'].'&extra=1')->assertGone();
        $this->get(route('transfer.public.show', ['token' => $token]))->assertGone();

        $this->travel(30)->minutes();
        $this->get($link['url'])->assertGone();
        $this->post($link['url'])->assertGone();
    }

    public function test_clean_files_are_private_idempotent_and_accessible_only_in_the_receiving_branch(): void
    {
        [$owner, $tenant, $branch] = $this->shop('transfer-clean');
        $scanner = $this->mock(UploadMalwareScanner::class);
        $scanner->shouldReceive('scan')->twice()->andReturn(true);
        $scanner->shouldReceive('available')->andReturn(true);
        $link = $this->issue($branch);
        $this->becomeGuest();

        $batch = bin2hex(random_bytes(16));
        $this->post($link['url'], [
            'upload_pin' => $this->banglaDigits($link['pin']),
            'batch' => $batch,
            'documents' => [$this->png(), $this->pdf()],
        ])->assertRedirect($link['url'])->assertSessionHasNoErrors();
        $this->get($link['url'])->assertInertia(fn (AssertableInertia $page) => $page->where('remaining', 3)->where('received', true)
            ->missing('files')->missing('pin'));
        $this->post($link['url'], ['upload_pin' => $link['pin'], 'batch' => $batch])->assertRedirect($link['url'])->assertSessionHasNoErrors();
        $this->assertDatabaseCount('files', 2);
        $this->assertDatabaseCount('upload_sessions', 1);
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'transfer.received')->count());

        $image = DB::table('files')->where('mime', 'image/png')->first();
        $pdf = DB::table('files')->where('mime', 'application/pdf')->first();
        Storage::disk('transfer')->assertExists([$image->storage_key, $pdf->storage_key]);
        $this->assertSame(hash('sha256', Storage::disk('transfer')->get($image->storage_key)), $image->sha256);
        $this->assertNull(DB::table('files')->where('scan_status', '!=', 'clean')->first());

        $download = route('transfer.download', $image->id);
        $preview = route('transfer.preview', $image->id);
        $this->get($download)->assertRedirect(route('login'));
        $headers = $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->get($download)
            ->assertDownload()->headers;
        $this->assertStringContainsString("filename*=utf-8''".rawurlencode($image->original_name), $headers->get('Content-Disposition'));
        $shown = $this->get($preview)->assertOk()->assertHeader('Content-Type', 'image/png')->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Content-Security-Policy', "default-src 'none'; sandbox");
        $this->assertStringStartsWith('inline', $shown->headers->get('Content-Disposition'));
        // The page draws a PDF from these bytes; a browser asked for the address itself only saves the file.
        $shown = $this->get(route('transfer.preview', $pdf->id))->assertOk()->assertHeader('Content-Type', 'application/pdf')
            ->assertHeader('X-Content-Type-Options', 'nosniff')->assertHeader('Content-Security-Policy', "default-src 'none'; sandbox")
            ->assertHeader('Cache-Control', 'no-store, private')->assertHeader('Referrer-Policy', 'no-referrer');
        $this->assertStringStartsWith('attachment', $shown->headers->get('Content-Disposition'));
        $this->assertSame(Storage::disk('transfer')->get($pdf->storage_key), $shown->streamedContent());
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('files.data', 2)->where('sessions.0.received', 2)->missing('files.data.0.storage_key')
            ->where('files.data.0.previewKind', 'pdf')->where('files.data.0.previewUrl', route('transfer.preview', $pdf->id))
            ->where('files.data.1.previewKind', 'image'));

        $otherBranch = $this->branch($tenant, 'SECOND');
        $this->withSession(['workspace_branch' => $otherBranch])->get($download)->assertNotFound();
        $this->post(route('transfer.revoke', $link['id']))->assertNotFound();
        [, $otherTenant, $otherBranch] = $this->shop('transfer-other');
        $this->withSession(['workspace_branch' => $otherBranch])->get($download)->assertNotFound();
        $this->expectException(QueryException::class);
        DB::table('files')->where('id', $image->id)->update(['tenant_id' => $otherTenant]);
    }

    public function test_a_pdf_preview_is_refused_outside_the_receiving_branch_role_plan_and_lifetime(): void
    {
        [$owner, $tenant, $branch] = $this->shop('transfer-preview');
        $scanner = $this->mock(UploadMalwareScanner::class);
        $scanner->shouldReceive('available')->andReturn(true);
        $scanner->shouldReceive('scan')->andReturn(true);
        $link = $this->issue($branch);
        $this->becomeGuest();
        $this->upload($link, [$this->pdf()])->assertSessionHasNoErrors();
        $url = route('transfer.preview', DB::table('files')->value('id'));
        $this->get($url)->assertRedirect(route('login'));

        $user = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $user->id, 'all_branches' => false, 'status' => 'active',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, 'cashier');
        $this->actingAs($user)->withSession(['workspace_branch' => $branch])->get($url)->assertForbidden();
        TenantRoles::assign($user, $tenant, 'operator');
        $this->get($url)->assertOk();

        $this->actingAs($owner)->withSession(['workspace_branch' => $this->branch($tenant, 'SECOND')])->get($url)->assertNotFound();
        [$stranger, , $otherBranch] = $this->shop('transfer-preview-other');
        $this->actingAs($stranger)->withSession(['workspace_branch' => $otherBranch])->get($url)->assertNotFound();

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M06']])]);
        $this->get($url)->assertForbidden();
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M11']])]);
        DB::table('files')->update(['scan_status' => 'pending']);
        $this->get($url)->assertNotFound();
        DB::table('files')->update(['scan_status' => 'clean', 'expires_at' => now()->subSecond()]);
        $this->get($url)->assertNotFound();
    }

    public function test_a_file_may_be_20_mb_and_a_send_is_held_to_what_the_server_takes(): void
    {
        $this->assertSame(['file' => 20, 'total' => 100], FileTransfers::limits('64M', '128M'));
        $this->assertSame(['file' => 20, 'total' => 39], FileTransfers::limits('40M', '40M'));
        $this->assertSame(['file' => 2, 'total' => 7], FileTransfers::limits('2M', '8M'));
        $this->assertSame(['file' => 20, 'total' => 100], FileTransfers::limits('1G', '0'));

        [, , $branch] = $this->shop('transfer-large');
        $scanner = $this->mock(UploadMalwareScanner::class);
        $scanner->shouldReceive('available')->andReturn(true);
        $scanner->shouldReceive('scan')->once()->andReturn(true);
        $link = $this->issue($branch);
        $this->becomeGuest();
        $limits = FileTransfers::limits();
        $this->get($link['url'])->assertInertia(fn (AssertableInertia $page) => $page
            ->where('maxMiB', $limits['file'])->where('maxTotalMiB', $limits['total']));
        $this->upload($link, [UploadedFile::fake()->create('album.pdf', 20480, 'application/pdf')])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('files', ['size_bytes' => 20 * 1048576]);
    }

    public function test_pin_mime_size_capacity_and_malware_are_checked_without_saving_partial_batches(): void
    {
        [, , $branch] = $this->shop('transfer-validation');
        $this->mock(UploadMalwareScanner::class)->shouldReceive('available')->andReturn(true);
        $link = $this->issue($branch);
        $this->becomeGuest();
        $wrongPin = $link['pin'] === '000000' ? '111111' : '000000';
        $this->post($link['url'], ['upload_pin' => $wrongPin, 'batch' => str_repeat('a', 32)])
            ->assertRedirect($link['url'])->assertSessionHasErrors(['upload_pin' => __('transfer.wrong_pin', [], 'bn')])->assertSessionMissing('_old_input.upload_pin');
        $this->upload($link, [UploadedFile::fake()->create('sample.svg', 1, 'image/svg+xml')])->assertSessionHasErrors('documents.0');
        $this->upload($link, [UploadedFile::fake()->create('large.pdf', 20481, 'application/pdf')])->assertSessionHasErrors('documents.0');
        DB::table('upload_sessions')->where('id', $link['id'])->update(['max_files' => 1]);
        $this->upload($link, [$this->png(), $this->pdf()])->assertSessionHasErrors('documents');
        DB::table('upload_sessions')->where('id', $link['id'])->update(['max_files' => 5]);

        $scanner = $this->mock(UploadMalwareScanner::class);
        $scanner->shouldReceive('scan')->times(3)->andReturn(true, false, null);
        $this->upload($link, [$this->png(), $this->pdf()])->assertSessionHasErrors('documents');
        $this->upload($link, [$this->png()])->assertSessionHasErrors('documents');
        $this->assertDatabaseCount('files', 0);
        $this->assertSame([], Storage::disk('transfer')->allFiles());
    }

    public function test_revocation_and_expiry_prevent_new_uploads_and_cleanup_removes_aged_files(): void
    {
        [$owner, $tenant, $branch] = $this->shop('transfer-expiry');
        $scanner = $this->mock(UploadMalwareScanner::class);
        $scanner->shouldReceive('available')->andReturn(true);
        $scanner->shouldReceive('scan')->once()->andReturn(true);
        $link = $this->issue($branch);
        $this->becomeGuest();
        $this->upload($link, [$this->png()])->assertSessionHasNoErrors();
        $file = DB::table('files')->first();
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])
            ->post(route('transfer.revoke', $link['id']))->assertRedirect(route('transfer.studio'));
        $this->post(route('transfer.revoke', $link['id']))->assertRedirect(route('transfer.studio'));
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'transfer.revoked')->count());
        $this->becomeGuest();
        $this->get($link['url'])->assertGone();
        $this->upload($link, [$this->png()])->assertGone();

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])
            ->get(route('transfer.download', $file->id))->assertOk();
        $newLink = $this->issue($branch);
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()]);
        $this->becomeGuest();
        $this->get($newLink['url'])->assertGone();
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()->addDays(3)]);

        $this->travel(24)->hours();
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])
            ->get(route('transfer.download', $file->id))->assertNotFound();
        $this->artisan('transfers:prune')->assertSuccessful();
        $this->assertDatabaseCount('files', 0);
        $this->assertDatabaseCount('upload_sessions', 0);
        Storage::disk('transfer')->assertMissing($file->storage_key);
        $this->artisan('transfers:prune')->assertSuccessful();
    }

    public function test_inbox_queries_remain_bounded_as_more_links_are_created(): void
    {
        [, $tenant, $branch] = $this->shop('transfer-inbox');
        $this->mock(UploadMalwareScanner::class)->shouldReceive('available')->andReturn(true);
        $this->issue($branch);

        $count = function (): int {
            DB::enableQueryLog();
            DB::flushQueryLog();
            $this->get(route('transfer.studio'))->assertOk();
            $queries = collect(DB::getQueryLog())->filter(fn (array $query): bool => str_contains($query['query'], 'upload_sessions') || str_contains($query['query'], 'files'));
            DB::disableQueryLog();

            return $queries->count();
        };

        $this->assertSame(2, $count());
        for ($i = 0; $i < 20; $i++) {
            DB::table('upload_sessions')->insert([
                'tenant_id' => $tenant, 'branch_id' => $branch, 'token_hash' => hash('sha256', (string) $i),
                'pin_hash' => 'test-fixture', 'state' => 'active', 'max_files' => 5, 'expires_at' => now()->addMinutes(30),
                'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        $this->assertSame(2, $count());
    }

    /** @return array{User, int, int} */
    private function shop(string $slug, array $modules = ['M11']): array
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

    private function branch(int $tenant, string $code): int
    {
        return DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => $code, 'name_bn' => 'অন্য শাখা', 'status' => 'active',
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    /** @return array{id: int, url: string, pin: string, expiresAt: string} */
    private function issue(int $branch): array
    {
        $this->withSession(['workspace_branch' => $branch])->post(route('transfer.issue'))
            ->assertRedirect(route('transfer.studio'))->assertSessionHas('transfer.link');

        return Crypt::decrypt(session()->get('transfer.link'))['link'];
    }

    private function becomeGuest(): void
    {
        Auth::logout();
        session()->flush();
    }

    /** @param list<UploadedFile> $documents */
    private function upload(array $link, array $documents): TestResponse
    {
        return $this->post($link['url'], [
            'upload_pin' => $link['pin'], 'batch' => bin2hex(random_bytes(16)), 'documents' => $documents,
        ]);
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
