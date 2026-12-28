<?php

namespace Tests\Feature;

use App\Models\User;
use App\PlanCatalog;
use App\TenantRoles;
use App\UsageLog;
use App\VoterSlips;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

/**
 * M09, FR-09-01, 09-11 to 09-15. The list of voters never reaches the server, so there is nothing of it to test here:
 * these tests cover the authorization a platform reviewer records, who may open the page, and the only things the
 * server takes in (a count per print batch, and that a list was loaded or deleted). Every name and number below is invented.
 */
class VoterSlipTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_the_module_is_not_a_plan_module_and_the_public_site_does_not_list_it(): void
    {
        $this->assertArrayNotHasKey('M09', PlanCatalog::MODULES);
        $this->get(route('home'))->assertOk()->assertDontSee('voter-slips', false);
        $this->get(route('site.sitemap'))->assertDontSee('voter-slips', false);
        $this->get(route('voter-slips.show'))->assertRedirect(route('login'));
        $this->post(route('voter-slips.printed'), ['batch' => (string) Str::uuid(), 'count' => 3])->assertRedirect(route('login'));
    }

    public function test_only_a_shop_reviewer_with_a_second_factor_can_record_an_authorization_and_every_field_is_checked(): void
    {
        [$owner, $tenant] = $this->shop('slip-shop');
        $slug = 'slip-shop';
        [$reviewer, $code] = $this->reviewer();
        $form = $this->authorizationInput();

        $this->actingAs($owner)->get(route('admin.voter-slips.show', $slug))->assertForbidden();
        $this->post(route('admin.voter-slips.record', $slug), $form)->assertForbidden();

        $this->actingAs($reviewer)->get(route('admin.voter-slips.show', $slug))->assertRedirect(route('admin.two-factor.show'));
        $this->post(route('admin.voter-slips.record', $slug), $form)->assertRedirect(route('admin.two-factor.show'));
        $this->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])->assertRedirect();
        $this->actingAs($reviewer->fresh());

        $this->get(route('admin.voter-slips.show', $slug))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('PlatformVoterSlip', shouldExist: false)->where('authorization', null)->where('insider', false)->has('history', 0));

        $url = route('admin.voter-slips.show', $slug);
        foreach ([
            [['reviewed' => null], 'reviewed'],
            [['reference' => 'x'], 'reference'],
            [['valid_to' => now('Asia/Dhaka')->subDay()->format('Y-m-d')], 'valid_to'],
            [['valid_to' => '2026-01-01'], 'valid_to'],
            [['retention_days' => 0], 'retention_days'],
            [['retention_days' => VoterSlips::RETENTION_LIMIT + 1], 'retention_days'],
            [['valid_from' => '31/12/2026'], 'valid_from'],
        ] as [$change, $field]) {
            $this->from($url)->post(route('admin.voter-slips.record', $slug), [...$form, ...$change])->assertSessionHasErrors($field);
        }
        $this->assertDatabaseMissing('audit_logs', ['event_code' => VoterSlips::RECORDED]);

        $this->post(route('admin.voter-slips.record', $slug), [...$form, 'extra' => 'ignored', 'voter_name' => 'Nobody'])->assertRedirect($url);
        $entry = DB::table('audit_logs')->where('event_code', VoterSlips::RECORDED)->sole();
        $this->assertSame($tenant, $entry->tenant_id);
        $this->assertSame($reviewer->id, $entry->user_id);
        $this->assertEqualsCanonicalizing(
            ['reference', 'authority', 'election', 'scope', 'valid_from', 'valid_to', 'retention_days'],
            array_keys(json_decode($entry->changes, true)),
        );
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->where('authorization.state', 'active')->where('authorization.reference', 'TEST-REF-001')->where('authorization.retention_days', 30)
            ->has('history', 1));
    }

    public function test_a_reviewer_who_works_in_the_shop_or_a_shop_that_is_not_active_cannot_be_authorized(): void
    {
        [$owner, , $branch] = $this->shop('own-shop');
        $this->shop('pending-shop');
        DB::table('tenants')->where('slug', 'pending-shop')->update(['status' => 'pending']);
        [$reviewer, $code] = $this->reviewer();
        DB::table('memberships')->insert([
            'tenant_id' => DB::table('tenants')->where('slug', 'own-shop')->value('id'), 'user_id' => $reviewer->id, 'branch_id' => $branch,
            'all_branches' => false, 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->actingAs($reviewer)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])->assertRedirect();
        $this->actingAs($reviewer->fresh());

        $this->get(route('admin.voter-slips.show', 'own-shop'))->assertInertia(fn (AssertableInertia $page) => $page->where('insider', true));
        $this->post(route('admin.voter-slips.record', 'own-shop'), $this->authorizationInput())->assertForbidden();
        $this->post(route('admin.voter-slips.record', 'pending-shop'), $this->authorizationInput())->assertStatus(409);
        $this->post(route('admin.voter-slips.record', 'missing-shop'), $this->authorizationInput())->assertNotFound();
        $this->post(route('admin.voter-slips.revoke', 'pending-shop'), ['reason' => 'No authorization exists'])->assertStatus(409);
        $this->assertDatabaseMissing('audit_logs', ['event_code' => VoterSlips::RECORDED]);
        $this->assertNotNull($owner);
    }

    public function test_the_authorization_is_scheduled_active_expired_or_revoked_by_its_newest_event_and_its_dates(): void
    {
        [, $tenant] = $this->shop('state-shop');
        $this->assertNull(VoterSlips::authorization($tenant));
        $this->assertFalse(VoterSlips::allows($tenant));

        $record = fn (string $from, string $to) => $this->record($tenant, $from, $to);
        $today = now('Asia/Dhaka');

        $record($today->copy()->addDay()->format('Y-m-d'), $today->copy()->addDays(5)->format('Y-m-d'));
        $this->assertSame('scheduled', VoterSlips::authorization($tenant)['state']);
        $this->assertFalse(VoterSlips::allows($tenant));

        $record($today->format('Y-m-d'), $today->format('Y-m-d'));
        $this->assertSame('active', VoterSlips::authorization($tenant)['state']);
        $this->assertTrue(VoterSlips::allows($tenant));

        $this->travel(2)->days();
        $this->assertSame('expired', VoterSlips::authorization($tenant)['state']);
        $this->assertFalse(VoterSlips::allows($tenant));
        $this->travelBack();

        $record($today->copy()->subDay()->format('Y-m-d'), $today->copy()->addDays(5)->format('Y-m-d'));
        $this->assertTrue(VoterSlips::allows($tenant));
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()]);
        $this->assertFalse(VoterSlips::allows($tenant), 'a lapsed plan term ends the right to import and print');
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()->addDay()]);
        $this->assertTrue(VoterSlips::allows($tenant));

        $this->revoke($tenant);
        $state = VoterSlips::authorization($tenant);
        $this->assertSame('revoked', $state['state']);
        $this->assertSame('TEST-REF-001', $state['reference'], 'a revoked authorization still shows what it was');
        $this->assertFalse(VoterSlips::allows($tenant));
    }

    public function test_a_reviewer_can_end_an_authorization_once_and_it_needs_a_reason(): void
    {
        [, $tenant] = $this->shop('end-shop');
        [$reviewer, $code] = $this->reviewer();
        $this->record($tenant, '2026-01-01', now('Asia/Dhaka')->addDays(10)->format('Y-m-d'));
        $this->actingAs($reviewer)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])->assertRedirect();
        $this->actingAs($reviewer->fresh());
        $url = route('admin.voter-slips.show', 'end-shop');

        $this->from($url)->post(route('admin.voter-slips.revoke', 'end-shop'), ['reason' => 'no'])->assertSessionHasErrors('reason');
        $this->post(route('admin.voter-slips.revoke', 'end-shop'), ['reason' => 'The Commission withdrew the permission'])->assertRedirect($url);
        $this->post(route('admin.voter-slips.revoke', 'end-shop'), ['reason' => 'The Commission withdrew the permission'])->assertRedirect($url);

        $this->assertSame(1, DB::table('audit_logs')->where('event_code', VoterSlips::REVOKED)->count());
        $this->assertSame('revoked', VoterSlips::authorization($tenant)['state']);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page->where('authorization.state', 'revoked')
            ->where('authorization.reason', 'The Commission withdrew the permission')->has('history', 2));
    }

    public function test_only_an_owner_or_manager_of_a_shop_with_an_authorization_on_record_opens_the_page(): void
    {
        [$tenant, $branch, $owner] = $this->shopWithOwner('role-shop');
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $page = route('voter-slips.show');

        $this->get($page)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $inertia) => $inertia->where('shopMenu.urls.voterSlip', null));

        $this->record($tenant, '2026-01-01', now('Asia/Dhaka')->addDays(10)->format('Y-m-d'));
        $this->get($page)->assertInertia(fn (AssertableInertia $inertia) => $inertia
            ->component('VoterSlips', shouldExist: false)->where('allowed', true)->where('planRunning', true)
            ->where('authorization.state', 'active')->where('authorization.valid_to', now('Asia/Dhaka')->addDays(10)->format('Y-m-d'))
            ->missing('authorization.reason')->where('limits.batch', 500)->where('shop.id', $tenant));
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $inertia) => $inertia->where('shopMenu.urls.voterSlip', $page));
        $this->get($page)->assertHeader('Cache-Control', 'no-store, private');

        foreach (['operator', 'cashier', 'accountant'] as $role) {
            $staff = User::factory()->create();
            $this->addStaff($staff, $tenant, $branch, $role);
            $this->actingAs($staff)->withSession(['workspace_branch' => $branch])->get($page)->assertForbidden();
            $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $inertia) => $inertia->where('shopMenu.urls.voterSlip', null));
        }
        $manager = User::factory()->create();
        $this->addStaff($manager, $tenant, $branch, 'manager');
        $this->actingAs($manager)->withSession(['workspace_branch' => $branch])->get($page)->assertOk();

        [$otherTenant, $otherBranch, $otherOwner] = $this->shopWithOwner('other-shop');
        $this->actingAs($otherOwner)->withSession(['workspace_branch' => $otherBranch])->get($page)->assertForbidden();
        $this->assertNotSame($tenant, $otherTenant);
    }

    public function test_a_running_authorization_that_has_ended_still_opens_the_page_but_cannot_load_or_print(): void
    {
        [$tenant, $branch, $owner] = $this->shopWithOwner('ended-shop');
        $this->record($tenant, '2026-01-01', now('Asia/Dhaka')->addDays(10)->format('Y-m-d'));
        $this->revoke($tenant);
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);

        $this->get(route('voter-slips.show'))->assertInertia(fn (AssertableInertia $page) => $page->where('allowed', false)->where('authorization.state', 'revoked'));
        $this->post(route('voter-slips.printed'), ['batch' => (string) Str::uuid(), 'count' => 3])->assertForbidden();
        $this->post(route('voter-slips.dataset'), ['event' => 'imported', 'rows' => 10, 'expires_on' => now('Asia/Dhaka')->format('Y-m-d')])->assertForbidden();
        $this->post(route('voter-slips.dataset'), ['event' => 'wiped', 'rows' => 10, 'reason' => 'authorization_ended'])->assertRedirect();
        $this->assertSame(0, DB::table('usage_logs')->where('metric', VoterSlips::METRIC)->count());
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', VoterSlips::WIPED)->count());
    }

    public function test_a_print_batch_is_recorded_as_a_count_once_and_nothing_about_the_voters(): void
    {
        [$tenant, $branch, $owner] = $this->shopWithOwner('print-shop');
        $this->record($tenant, '2026-01-01', now('Asia/Dhaka')->addDays(10)->format('Y-m-d'));
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $batch = (string) Str::uuid();

        $this->assertSame('M09', UsageLog::METRICS[VoterSlips::METRIC]);
        $this->post(route('voter-slips.printed'), ['batch' => $batch, 'count' => 25, 'name' => 'Invented Voter', 'voter_no' => '000000'])->assertRedirect();
        $this->post(route('voter-slips.printed'), ['batch' => $batch, 'count' => 25])->assertRedirect();
        $this->post(route('voter-slips.printed'), ['batch' => (string) Str::uuid(), 'count' => 500])->assertRedirect();

        $rows = DB::table('usage_logs')->where('metric', VoterSlips::METRIC)->orderBy('id')->get();
        $this->assertCount(2, $rows);
        $this->assertSame([$tenant, 'M09', 25], [$rows[0]->tenant_id, $rows[0]->module_code, (int) $rows[0]->units]);
        $this->assertNotNull($rows[0]->subscription_id);
        $this->assertStringNotContainsString('Invented', json_encode($rows));
        $this->assertStringNotContainsString('000000', json_encode($rows));

        foreach ([['batch' => 'not-a-uuid', 'count' => 3], ['batch' => (string) Str::uuid(), 'count' => 0], ['batch' => (string) Str::uuid(), 'count' => 501], ['count' => 3], ['batch' => (string) Str::uuid()]] as $bad) {
            $this->from(route('voter-slips.show'))->post(route('voter-slips.printed'), $bad)->assertSessionHasErrors();
        }
        $this->assertSame(2, DB::table('usage_logs')->where('metric', VoterSlips::METRIC)->count());

        $this->get(route('voter-slips.show'))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('batches', 2)->where('batches.0.units', 500)->where('batches.1.units', 25)->missing('batches.0.name'));
    }

    public function test_candidate_slips_need_the_candidates_approval_and_the_candidate_is_written_down_once(): void
    {
        [$tenant, $branch, $owner] = $this->shopWithOwner('candidate-shop');
        $this->record($tenant, '2026-01-01', now('Asia/Dhaka')->addDays(10)->format('Y-m-d'));
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $printed = fn (array $more = []) => $this->from(route('voter-slips.show'))
            ->post(route('voter-slips.printed'), ['batch' => (string) Str::uuid(), 'count' => 4, ...$more]);
        $noted = fn () => DB::table('audit_logs')->where('tenant_id', $tenant)->where('event_code', VoterSlips::CANDIDATE_PRINTED)->orderBy('id')->pluck('changes');

        foreach ([
            [['candidate' => 'Invented Candidate'], 'candidate_approved'],
            [['candidate' => 'Invented Candidate', 'candidate_approved' => 0], 'candidate_approved'],
            [['candidate' => '', 'candidate_approved' => 1], 'candidate'],
            [['candidate' => str_repeat('a', VoterSlips::CANDIDATE_NAME_LIMIT + 1), 'candidate_approved' => 1], 'candidate'],
            [['candidate_approved' => 1], 'candidate_approved'],
        ] as [$bad, $field]) {
            $printed($bad)->assertSessionHasErrors($field);
        }
        $this->assertSame(0, DB::table('usage_logs')->where('metric', VoterSlips::METRIC)->count(), 'a refused batch is not counted');
        $this->assertCount(0, $noted());

        $printed()->assertSessionHasNoErrors();
        $this->assertCount(0, $noted(), 'plain slips name nobody');
        $printed(['candidate' => 'Invented Candidate', 'candidate_approved' => 1])->assertSessionHasNoErrors();
        $printed(['candidate' => 'Invented Candidate', 'candidate_approved' => 1])->assertSessionHasNoErrors();
        $printed(['candidate' => 'Another Invented', 'candidate_approved' => 1])->assertSessionHasNoErrors();

        $this->assertSame(4, DB::table('usage_logs')->where('metric', VoterSlips::METRIC)->count());
        $this->assertSame(['Invented Candidate', 'Another Invented'], $noted()->map(fn (string $changes) => json_decode($changes, true)['candidate'])->all());
        $this->assertTrue(VoterSlips::history($tenant)->contains(fn (array $entry) => $entry['event'] === VoterSlips::CANDIDATE_PRINTED));
        $this->assertSame('active', VoterSlips::authorization($tenant)['state'], 'a candidate note is not an authorization decision');
    }

    public function test_loading_a_list_is_recorded_with_a_count_and_a_last_day_inside_what_the_reviewer_allowed(): void
    {
        [$tenant, $branch, $owner] = $this->shopWithOwner('load-shop');
        $today = now('Asia/Dhaka');
        $this->record($tenant, '2026-01-01', $today->copy()->addDays(20)->format('Y-m-d'), 10);
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $route = route('voter-slips.dataset');
        $last = $today->copy()->addDays(10)->format('Y-m-d');

        foreach ([
            ['event' => 'imported', 'rows' => 0, 'expires_on' => $last],
            ['event' => 'imported', 'rows' => VoterSlips::DATASET_LIMIT + 1, 'expires_on' => $last],
            ['event' => 'imported', 'rows' => 5, 'expires_on' => $today->copy()->subDay()->format('Y-m-d')],
            ['event' => 'imported', 'rows' => 5, 'expires_on' => $today->copy()->addDays(11)->format('Y-m-d')],
            ['event' => 'imported', 'rows' => 5],
            ['event' => 'imported', 'rows' => 5, 'expires_on' => $last, 'reason' => 'manual'],
            ['event' => 'wiped', 'rows' => 5, 'reason' => 'whatever'],
            ['event' => 'wiped', 'rows' => 5, 'reason' => 'manual', 'expires_on' => $last],
            ['event' => 'other', 'rows' => 5],
        ] as $bad) {
            $this->from(route('voter-slips.show'))->post($route, $bad)->assertSessionHasErrors();
        }
        $this->assertSame(0, DB::table('audit_logs')->whereIn('event_code', [VoterSlips::IMPORTED, VoterSlips::WIPED])->count());

        $this->post($route, ['event' => 'imported', 'rows' => 1200, 'expires_on' => $last, 'name' => 'Invented Voter'])->assertRedirect();
        $this->post($route, ['event' => 'wiped', 'rows' => 1200, 'reason' => 'expired'])->assertRedirect();

        $imported = DB::table('audit_logs')->where('event_code', VoterSlips::IMPORTED)->sole();
        $wiped = DB::table('audit_logs')->where('event_code', VoterSlips::WIPED)->sole();
        $this->assertEquals(['rows' => 1200, 'expires_on' => $last], json_decode($imported->changes, true));
        $this->assertEquals(['rows' => 1200, 'reason' => 'expired'], json_decode($wiped->changes, true));
        $this->assertSame([VoterSlips::DATASET, (string) $tenant, $owner->id], [$imported->subject_type, $imported->subject_ref, $imported->user_id]);
    }

    public function test_the_last_day_cannot_pass_the_end_of_the_authorization(): void
    {
        [$tenant, $branch, $owner] = $this->shopWithOwner('cap-shop');
        $today = now('Asia/Dhaka');
        $this->record($tenant, '2026-01-01', $today->copy()->addDays(3)->format('Y-m-d'), 30);
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);

        $this->from(route('voter-slips.show'))->post(route('voter-slips.dataset'), ['event' => 'imported', 'rows' => 5, 'expires_on' => $today->copy()->addDays(4)->format('Y-m-d')])
            ->assertSessionHasErrors('expires_on');
        $this->post(route('voter-slips.dataset'), ['event' => 'imported', 'rows' => 5, 'expires_on' => $today->copy()->addDays(3)->format('Y-m-d')])->assertRedirect();
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', VoterSlips::IMPORTED)->count());
    }

    public function test_the_shop_page_and_the_dashboard_use_a_fixed_number_of_queries(): void
    {
        [$tenant, $branch, $owner] = $this->shopWithOwner('count-shop');
        $this->record($tenant, '2026-01-01', now('Asia/Dhaka')->addDays(10)->format('Y-m-d'));
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $count = function (string $url): int {
            $queries = 0;
            DB::listen(function (QueryExecuted $query) use (&$queries): void {
                $queries++;
            });
            $this->get($url)->assertOk();

            return $queries;
        };

        $this->get(route('voter-slips.show'));
        $before = $count(route('voter-slips.show'));
        foreach (range(1, 4) as $unused) {
            UsageLog::record($tenant, null, VoterSlips::METRIC, 'voter-slip:'.Str::uuid(), '7');
        }
        $this->assertSame($before, $count(route('voter-slips.show')), 'more print batches must not add queries');
        $this->assertLessThanOrEqual(25, $before);
    }

    public function test_the_page_gets_the_shops_address_to_start_off_the_printer_line(): void
    {
        [$tenant, $branch, $owner] = $this->shopWithOwner('press-shop');
        $this->record($tenant, '2026-01-01', now('Asia/Dhaka')->addDays(10)->format('Y-m-d'));
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $address = function (?string $bn, ?string $en): void {
            $this->get(route('voter-slips.show'))->assertInertia(fn (AssertableInertia $page) => $page->where('shop.address_bn', $bn)->where('shop.address_en', $en));
        };

        $address(null, null);

        DB::table('tenants')->where('id', $tenant)->update(['settings' => json_encode(['profile' => ['address_bn' => 'নমুনা বাজার']])]);
        $address('নমুনা বাজার', 'নমুনা বাজার');

        DB::table('tenants')->where('id', $tenant)->update(['settings' => json_encode(['profile' => ['address_bn' => 'নমুনা বাজার', 'address_en' => 'Sample Bazar']])]);
        $address('নমুনা বাজার', 'Sample Bazar');

        DB::table('branches')->where('id', $branch)->update(['address' => 'শাখার ঠিকানা']);
        $address('শাখার ঠিকানা', 'শাখার ঠিকানা');
    }

    public function test_the_platform_list_shows_where_every_shop_stands_to_a_shop_reviewer_only(): void
    {
        [$owner, $authorized] = $this->shop('alpha-shop');
        [, $waiting] = $this->shop('beta-shop');
        [, $paused] = $this->shop('gamma-shop');
        DB::table('tenants')->where('id', $paused)->update(['status' => 'suspended']);
        $until = now('Asia/Dhaka')->addDays(10)->format('Y-m-d');
        $this->record($authorized, '2026-01-01', $until);
        $this->record($paused, '2026-01-01', $until);
        $this->revoke($paused);
        UsageLog::record($authorized, null, VoterSlips::METRIC, 'voter-slip:'.Str::uuid(), '25');
        UsageLog::record($authorized, null, VoterSlips::METRIC, 'voter-slip:'.Str::uuid(), '5');
        $list = route('admin.voter-slips.index');

        $this->actingAs($owner)->get($list)->assertForbidden();
        [$reviewer, $code] = $this->reviewer();
        $this->actingAs($reviewer)->get($list)->assertRedirect(route('admin.two-factor.show'));
        $this->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])->assertRedirect();
        $this->actingAs($reviewer->fresh());

        $this->get($list)->assertInertia(fn (AssertableInertia $page) => $page->component('PlatformVoterSlips', shouldExist: false)
            ->where('view', 'all')->has('shops.data', 2)
            ->where('shops.data.0.url', route('admin.voter-slips.show', 'alpha-shop'))->where('shops.data.0.state', 'active')
            ->where('shops.data.0.valid_to', $until)->where('shops.data.0.printed', 30)
            ->where('shops.data.1.state', null)->where('shops.data.1.valid_to', null)->where('shops.data.1.printed', 0));
        $this->get($list.'?view=authorized')->assertInertia(fn (AssertableInertia $page) => $page->has('shops.data', 2)
            ->where('shops.data.1.status', 'suspended')->where('shops.data.1.state', 'revoked'));
        $this->get($list.'?q=beta')->assertInertia(fn (AssertableInertia $page) => $page->has('shops.data', 1)
            ->where('shops.data.0.url', route('admin.voter-slips.show', 'beta-shop')));
        $this->from($list)->get($list.'?view=other')->assertSessionHasErrors('view');

        $queries = 0;
        DB::listen(function (QueryExecuted $query) use (&$queries): void {
            $queries++;
        });
        $this->get($list)->assertOk();
        $before = $queries;
        $this->record($waiting, '2026-01-01', $until);
        UsageLog::record($waiting, null, VoterSlips::METRIC, 'voter-slip:'.Str::uuid(), '7');
        $queries = 0;
        $this->get($list)->assertOk();
        $this->assertSame($before, $queries, 'more authorized shops must not add queries');
    }

    /** @return array<string, mixed> */
    private function authorizationInput(): array
    {
        return [
            'reference' => 'TEST-REF-001', 'authority' => 'Test Election Office', 'election' => 'Test Election 2099',
            'scope' => 'Test area only', 'valid_from' => now('Asia/Dhaka')->subDay()->format('Y-m-d'),
            'valid_to' => now('Asia/Dhaka')->addDays(30)->format('Y-m-d'), 'retention_days' => 30, 'reviewed' => true,
        ];
    }

    private function revoke(int $tenant): void
    {
        DB::table('audit_logs')->insert([
            'tenant_id' => $tenant, 'user_id' => null, 'event_code' => VoterSlips::REVOKED, 'subject_type' => VoterSlips::AUTHORIZATION,
            'subject_ref' => (string) $tenant, 'request_id' => (string) Str::uuid(), 'created_at' => now(),
            'changes' => json_encode(['reason' => 'The Commission withdrew the permission']),
        ]);
    }

    private function record(int $tenant, string $from, string $to, int $retention = 30): void
    {
        DB::table('audit_logs')->insert([
            'tenant_id' => $tenant, 'user_id' => null, 'event_code' => VoterSlips::RECORDED, 'subject_type' => VoterSlips::AUTHORIZATION,
            'subject_ref' => (string) $tenant, 'request_id' => (string) Str::uuid(), 'created_at' => now(),
            'changes' => json_encode([
                'reference' => 'TEST-REF-001', 'authority' => 'Test Election Office', 'election' => 'Test Election 2099',
                'scope' => 'Test area only', 'valid_from' => $from, 'valid_to' => $to, 'retention_days' => $retention,
            ]),
        ]);
    }

    /** @return array{User, int, int} */
    private function shop(string $slug): array
    {
        [$tenant, $branch, $owner] = $this->shopWithOwner($slug);

        return [$owner, $tenant, $branch];
    }

    /** @return array{int, int, User} */
    private function shopWithOwner(string $slug): array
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
            'branch_limit' => 1, 'staff_limit' => 5, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDay(),
            'terms_snapshot' => json_encode(['modules' => ['M02']]), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return [$tenant, $branch, $owner];
    }

    private function addStaff(User $user, int $tenant, int $branch, string $role): void
    {
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'user_id' => $user->id, 'branch_id' => $branch, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);
    }

    /** @return array{User, string} */
    private function reviewer(): array
    {
        $authenticator = new Google2FA;
        $secret = $authenticator->generateSecretKey();
        $reviewer = User::factory()->create(['platform_shop_reviewer' => true, 'two_factor_secret' => $secret]);

        return [$reviewer, $authenticator->getCurrentOtp($secret)];
    }
}
