<?php

namespace Tests\Feature;

use App\Cashbook;
use App\Messaging;
use App\Models\User;
use App\Notifications\DaySummaryReady;
use App\PlatformOptions;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

/** A shop's owner sees the day in figures, and hears of it at night. */
class DaySummaryTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Notification::fake();
        Http::preventStrayRequests();
        // Ten at night in Dhaka.
        $this->travelTo(Carbon::parse('2026-12-27 16:00:00', 'UTC'));
    }

    public function test_the_page_shows_what_was_sold_taken_owed_and_spent_on_the_day(): void
    {
        $this->shop('day-figures');
        $this->sell(price: '100', paid: '40');
        $this->spend('15.50');

        $this->get(route('reports.day'))->assertOk()->assertInertia(fn (AssertableInertia $page) => $page->component('DaySummary')
            ->where('date', '2026-12-27')->where('totals.bills', 1)->where('totals.sales', '100.00')->where('totals.received', '40.00')
            ->where('totals.due', '60.00')->where('totals.expenses', '15.50')->where('totals.owed', '60.00')
            ->where('methods', [['method' => 'cash', 'amount' => '40.00']])->has('branches', 1));
        // An earlier day had none of it, but the money is still owed today.
        $this->get(route('reports.day', ['date' => '2026-12-26']))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('totals.sales', '0.00')->where('totals.expenses', '0.00')->where('totals.owed', '60.00'));
        $this->get(route('reports.day', ['date' => '2026-12-28']))->assertRedirect(route('reports.day'))->assertSessionHasErrors('date');
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.daySummary', route('reports.day')));
    }

    public function test_a_cashier_does_not_see_the_account_of_the_day(): void
    {
        [, $tenant, $branch] = $this->shop('day-guarded');
        $cashier = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'user_id' => $cashier->id, 'branch_id' => $branch, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($cashier, $tenant, 'cashier');

        $this->actingAs($cashier)->withSession(['workspace_branch' => $branch])->get(route('reports.day'))->assertForbidden();
    }

    public function test_the_owner_is_mailed_once_at_night_and_only_when_something_happened(): void
    {
        [$owner, $tenant] = $this->shop('day-busy');
        $this->sell(price: '100', paid: '40');
        [$idle] = $this->shop('day-idle');

        $this->artisan('summary:send')->expectsOutput('Sent the day to 1 shops.')->assertSuccessful();
        $this->artisan('summary:send')->expectsOutput('Sent the day to 0 shops.')->assertSuccessful();

        Notification::assertSentToTimes($owner, DaySummaryReady::class, 1);
        Notification::assertNotSentTo($idle, DaySummaryReady::class);
        $this->assertDatabaseHas('message_logs', ['channel' => 'mail', 'kind' => 'day_summary', 'user_id' => $owner->id, 'tenant_id' => $tenant, 'sent' => true]);
        $this->assertDatabaseMissing('message_logs', ['channel' => 'sms']);
        Notification::assertSentTo($owner, DaySummaryReady::class, function (DaySummaryReady $notification) use ($owner): bool {
            $mail = $notification->toMail($owner);

            return str_contains($mail->subject, '২৭-১২-২০২৬') && in_array('বিক্রি: ৳১০০.০০ (১ টি বিল)', $mail->introLines, true)
                && $mail->actionUrl === route('reports.day', ['date' => '2026-12-27']);
        });
        $this->assertNotNull(PlatformOptions::summaryLastRun());
    }

    public function test_a_shop_that_switched_it_off_gets_none(): void
    {
        [$owner] = $this->shop('day-off');
        $settings = ['name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'color' => 'blue', 'cards' => ['counter'], 'show_hours' => false];
        $this->put(route('manage.settings.update', 'day-off'), [...$settings, 'day_summary' => false])->assertSessionHasNoErrors();
        $this->get(route('manage.settings.edit', 'day-off'))->assertInertia(fn (AssertableInertia $page) => $page->where('settings.day_summary', false));
        // A save that does not mention it leaves the choice as it is.
        $this->put(route('manage.settings.update', 'day-off'), $settings)->assertSessionHasNoErrors();
        $this->sell(price: '100', paid: '40');

        $this->artisan('summary:send')->expectsOutput('Sent the day to 0 shops.');

        Notification::assertNotSentTo($owner, DaySummaryReady::class);
    }

    public function test_an_sms_goes_only_when_the_platform_owner_switched_it_on_and_both_can_be_sent_again(): void
    {
        [$owner] = $this->shop('day-texted', phone: '01712345678');
        $this->sell(price: '100', paid: '40');
        Messaging::save('sms', ['enabled' => true, 'api_key' => 'key-1', 'sender_id' => 'sender'], (int) $owner->id);
        PlatformOptions::saveSummaries(true, true, (int) $owner->id);
        Http::fake(['bulksmsbd.net/*' => Http::response(['response_code' => 202])]);

        $this->artisan('summary:send')->expectsOutput('Sent the day to 1 shops.');

        Http::assertSent(fn (Request $request): bool => $request['number'] === '8801712345678' && str_contains($request['message'], '৳১০০.০০'));
        // The next morning the platform owner sends both again: still the day they were about.
        $this->travelTo(Carbon::parse('2026-12-28 04:00:00', 'UTC'));
        $this->signInSuper();
        foreach (DB::table('message_logs')->where('kind', 'day_summary')->pluck('id') as $message) {
            $this->post(route('admin.messaging.resend', $message))->assertSessionHasNoErrors();
        }
        Http::assertSentCount(2);
        Notification::assertSentTo($owner, DaySummaryReady::class, fn (DaySummaryReady $notification): bool => str_contains($notification->toMail($owner)->subject, '২৭-১২-২০২৬'));
        Notification::assertSentToTimes($owner, DaySummaryReady::class, 2);
    }

    public function test_the_platform_owner_can_stop_it_for_everyone(): void
    {
        $this->shop('day-stopped');
        $this->sell(price: '100', paid: '40');
        $this->signInSuper();
        $this->get(route('admin.settings.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('summary.on', true)->where('summary.sms', false));
        $this->put(route('admin.settings.summary'), ['on' => false, 'sms' => false])->assertSessionHasNoErrors();

        $this->artisan('summary:send')->expectsOutput('Sent the day to 0 shops.');

        Notification::assertNothingSent();
    }

    /** @return array{User, int, int} */
    private function shop(string $slug, ?string $phone = null): array
    {
        auth()->guard('web')->logout();
        $owner = User::factory()->create(['phone' => $phone]);
        $this->flushSession()->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertSessionHasNoErrors();
        $tenant = (int) DB::table('tenants')->where('slug', $slug)->value('id');
        $branch = (int) DB::table('branches')->where('tenant_id', $tenant)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00', 'term_days' => 30,
            'branch_limit' => 2, 'staff_limit' => 5, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDays(5), 'ends_at' => now()->addDays(20),
            'terms_snapshot' => json_encode(['modules' => ['M02', 'M12', 'M13']]), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $branch]);

        return [$owner, $tenant, $branch];
    }

    /** A bill of today for the shop that is selected, with part of it paid in cash. */
    private function sell(string $price, string $paid): void
    {
        $tenant = (int) DB::table('tenants')->max('id');
        $branch = (int) DB::table('branches')->where('tenant_id', $tenant)->value('id');
        $category = DB::table('service_categories')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'PRINT', 'name_bn' => 'প্রিন্ট', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $service = DB::table('services')->insertGetId([
            'tenant_id' => $tenant, 'category_id' => $category, 'code' => 'COPY', 'name_bn' => 'প্রিন্ট কপি', 'unit' => 'piece',
            'base_price' => $price, 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->post(route('jobs.store'), [
            'branch_id' => $branch, 'submission' => Str::uuid()->toString(), 'priority' => 'normal',
            'items' => [['service_id' => $service, 'quantity' => '1', 'quoted_price' => $price]],
        ])->assertSessionHasNoErrors();
        $this->post(route('invoices.post', DB::table('service_jobs')->where('tenant_id', $tenant)->max('id')))->assertSessionHasNoErrors();
        $this->post(route('invoices.receive', DB::table('invoices')->where('tenant_id', $tenant)->max('id')), [
            'amount' => $paid, 'method' => 'cash', 'reference' => null, 'idempotency_key' => Str::uuid()->toString(),
        ])->assertSessionHasNoErrors();
    }

    private function spend(string $amount): void
    {
        $this->post(route('expenses.post'), [
            'branch_id' => (int) DB::table('branches')->max('id'), 'idempotency_key' => Str::uuid()->toString(), 'category' => '5100',
            'description' => 'Synthetic supplies', 'expense_date' => Cashbook::today(), 'amount' => $amount, 'method' => 'cash',
        ])->assertSessionHasNoErrors();
    }

    private function signInSuper(): void
    {
        auth()->guard('web')->logout();
        $member = User::factory()->create(['platform_super_admin' => true, 'two_factor_secret' => (new Google2FA)->generateSecretKey()]);
        $otp = (new Google2FA)->getCurrentOtp($member->two_factor_secret);
        $this->flushSession()->actingAs($member)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $otp])
            ->assertSessionHasNoErrors()->assertRedirect();
        $this->actingAs($member->fresh());
    }
}
