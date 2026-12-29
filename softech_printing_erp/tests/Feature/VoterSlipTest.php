<?php

namespace Tests\Feature;

use App\Models\User;
use App\PlanCatalog;
use App\UsageLog;
use App\VoterRecords;
use App\VoterSlips;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\Support\VoterShops;
use Tests\TestCase;

/**
 * M09, FR-09-01, 09-15: the authorization a platform reviewer records, who may open the pages, and what the platform
 * sees. What a shop saves and makes is in VoterRecordsTest. Every name and number below is invented.
 */
class VoterSlipTest extends TestCase
{
    use LazilyRefreshDatabase;
    use VoterShops;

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
        $this->get(route('voter-slips.lists.index'))->assertRedirect(route('login'));
        $this->post(route('voter-slips.runs.store'))->assertRedirect(route('login'));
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

    public function test_only_an_owner_or_manager_of_a_shop_with_an_authorization_on_record_opens_the_pages(): void
    {
        [$tenant, $branch, $owner] = $this->shopWithOwner('role-shop');
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $pages = [
            'voterSlip' => route('voter-slips.show'),
            'voterLists' => route('voter-slips.lists.index'),
            'voterCentres' => route('voter-slips.centres.index'),
            'voterCandidates' => route('voter-slips.candidates.index'),
            'voterBackup' => route('voter-slips.backup.show'),
        ];
        $menu = fn (bool $shown) => $this->get(route('dashboard'))->assertInertia(function (AssertableInertia $inertia) use ($pages, $shown): void {
            foreach ($pages as $key => $url) {
                $inertia->where('shopMenu.urls.'.$key, $shown ? $url : null);
            }
        });
        $forbidden = function () use ($pages): void {
            foreach ($pages as $url) {
                $this->get($url)->assertForbidden();
            }
        };

        $forbidden();
        $menu(false);

        $this->record($tenant, '2026-01-01', now('Asia/Dhaka')->addDays(10)->format('Y-m-d'));
        $this->get($pages['voterSlip'])->assertInertia(fn (AssertableInertia $inertia) => $inertia
            ->component('VoterSlips', shouldExist: false)->where('gate.allowed', true)->where('gate.planRunning', true)
            ->where('gate.state', 'active')->where('gate.validTo', now('Asia/Dhaka')->addDays(10)->format('Y-m-d'))
            ->where('limits.part', VoterSlips::BATCH_LIMIT)->where('limits.run', VoterRecords::RUN_LIMIT));
        $menu(true);
        foreach ($pages as $url) {
            $this->get($url)->assertOk()->assertHeader('Cache-Control', 'no-store, private');
        }

        foreach (['operator', 'cashier', 'accountant'] as $role) {
            $staff = User::factory()->create();
            $this->addStaff($staff, $tenant, $branch, $role);
            $this->actingAs($staff)->withSession(['workspace_branch' => $branch]);
            $forbidden();
            $menu(false);
        }
        $manager = User::factory()->create();
        $this->addStaff($manager, $tenant, $branch, 'manager');
        $this->actingAs($manager)->withSession(['workspace_branch' => $branch])->get($pages['voterSlip'])->assertOk();

        [$otherTenant, $otherBranch, $otherOwner] = $this->shopWithOwner('other-shop');
        $this->actingAs($otherOwner)->withSession(['workspace_branch' => $otherBranch]);
        $forbidden();
        $this->assertNotSame($tenant, $otherTenant);
    }

    public function test_withdrawing_an_authorization_deletes_the_shops_voter_lists_at_once(): void
    {
        [$tenant] = $this->shopWithOwner('withdrawn-shop');
        $this->record($tenant, '2026-01-01', now('Asia/Dhaka')->addDays(10)->format('Y-m-d'));
        VoterRecords::create($tenant, null, ['title' => 'নমুনা', 'note' => null, 'voter_centre_id' => null, 'details' => VoterRecords::details([])], [
            ['serial' => 1, 'voter_no' => '999999900001', 'name' => 'নমুনা ভোটার'],
        ]);
        [$reviewer, $code] = $this->reviewer();
        $this->actingAs($reviewer)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])->assertRedirect();
        $this->actingAs($reviewer->fresh());

        $this->post(route('admin.voter-slips.revoke', 'withdrawn-shop'), ['reason' => 'The Commission withdrew the permission'])->assertRedirect();

        $this->assertSame(0, DB::table('voter_lists')->count());
        $this->assertSame(0, DB::table('voters')->count());
        $wiped = DB::table('audit_logs')->where('event_code', VoterSlips::WIPED)->sole();
        $this->assertSame('authorization_ended', json_decode($wiped->changes, true)['reason']);
    }

    public function test_the_page_starts_the_printer_line_from_the_shops_own_details(): void
    {
        [$tenant, $branch, $owner] = $this->shopWithOwner('press-shop');
        $this->record($tenant, '2026-01-01', now('Asia/Dhaka')->addDays(10)->format('Y-m-d'));
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $printer = function (string $address, string $phone): void {
            $this->get(route('voter-slips.show'))->assertInertia(fn (AssertableInertia $page) => $page
                ->where('printer.name', 'পরীক্ষার দোকান')->where('printer.address', $address)->where('printer.phone', $phone));
        };

        $printer('', '');

        DB::table('tenants')->where('id', $tenant)->update(['settings' => json_encode(['profile' => ['address_bn' => 'নমুনা বাজার', 'phone' => '01700000000']])]);
        $printer('নমুনা বাজার', '01700000000');

        DB::table('branches')->where('id', $branch)->update(['address' => 'শাখার ঠিকানা']);
        $printer('শাখার ঠিকানা', '01700000000');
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
}
