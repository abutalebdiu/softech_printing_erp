<?php

namespace Tests\Feature;

use App\Messaging;
use App\Models\User;
use App\Notifications\PlanEndingSoon;
use App\PlatformOptions;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

/** A shop's owner hears, a few days ahead, that the plan is about to end. */
class PlanReminderTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Notification::fake();
        Http::preventStrayRequests();
        // Midday in Dhaka.
        $this->travelTo(Carbon::parse('2026-12-27 06:00:00', 'UTC'));
    }

    public function test_the_owner_is_mailed_once_when_the_plan_is_about_to_end(): void
    {
        [$owner, $tenant] = $this->shop('ending', endsInDays: 2);

        $this->artisan('plans:remind')->expectsOutput('Reminded 1 shops.')->assertSuccessful();
        $this->artisan('plans:remind')->expectsOutput('Reminded 0 shops.')->assertSuccessful();

        Notification::assertSentToTimes($owner, PlanEndingSoon::class, 1);
        $this->assertDatabaseHas('message_logs', ['channel' => 'mail', 'kind' => 'plan_reminder', 'user_id' => $owner->id, 'tenant_id' => $tenant, 'sent' => true]);
        $this->assertDatabaseMissing('message_logs', ['channel' => 'sms']);
        $mail = (new PlanEndingSoon('দোকান', null, '29-12-2026'))->toMail($owner);
        $this->assertSame(route('subscription.show'), $mail->actionUrl);
        $this->assertStringContainsString('29-12-2026', $mail->subject);
        $this->assertNotNull(PlatformOptions::reminderLastRun());
    }

    public function test_nobody_is_reminded_who_has_time_left_has_bought_the_next_term_or_is_not_open(): void
    {
        $this->shop('far-off', endsInDays: 10);
        [, $bought] = $this->shop('renewed', endsInDays: 2);
        $this->term($bought, startsAt: now()->addDays(2), endsAt: now()->addDays(32));
        [, $closed] = $this->shop('closed', endsInDays: 2);
        DB::table('tenants')->where('id', $closed)->update(['status' => 'suspended']);

        $this->artisan('plans:remind')->expectsOutput('Reminded 0 shops.')->assertSuccessful();

        Notification::assertNothingSent();
    }

    public function test_an_sms_goes_only_when_it_is_switched_on_and_the_gateway_is_ready(): void
    {
        [$owner] = $this->shop('texted', endsInDays: 1);
        Messaging::save('sms', ['enabled' => true, 'api_key' => 'key-1', 'sender_id' => 'sender'], (int) $owner->id);
        PlatformOptions::saveReminders(true, 3, true, (int) $owner->id);
        Http::fake(['bulksmsbd.net/*' => Http::response(['response_code' => 202])]);

        $this->artisan('plans:remind')->expectsOutput('Reminded 1 shops.');

        Http::assertSentCount(1);
        Http::assertSent(fn (Request $request): bool => $request['number'] === '8801712345678' && str_contains($request['message'], '28-12-2026'));
        $this->assertDatabaseHas('message_logs', ['channel' => 'sms', 'kind' => 'plan_reminder', 'sent' => true]);
    }

    public function test_nothing_is_marked_while_there_is_no_way_to_send_and_the_switch_stops_it(): void
    {
        $this->shop('waiting', endsInDays: 2);
        config(['mail.default' => 'log']);
        $this->artisan('plans:remind')->expectsOutput('Reminded 0 shops.');
        $this->assertDatabaseMissing('audit_logs', ['event_code' => 'subscription.reminder_sent']);

        config(['mail.default' => 'array']);
        PlatformOptions::saveReminders(false, 3, false, (int) User::factory()->create()->id);
        $this->artisan('plans:remind')->expectsOutput('Reminded 0 shops.');
        Notification::assertNothingSent();
    }

    public function test_the_platform_owner_sets_it_up_and_can_send_a_reminder_again(): void
    {
        [$owner] = $this->shop('again', endsInDays: 2);
        $this->artisan('plans:remind');
        $this->signInSuper();

        $this->get(route('admin.settings.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('reminder.on', true)->where('reminder.days', 3)->where('reminder.sms', false)->whereNot('reminder.lastRun', null));
        $this->put(route('admin.settings.reminders'), ['on' => true, 'days' => 30, 'sms' => false])->assertSessionHasErrors('days');
        $this->put(route('admin.settings.reminders'), ['on' => true, 'days' => 7, 'sms' => true])->assertSessionHasNoErrors();
        $this->assertSame(7, PlatformOptions::reminderDays());
        $this->assertTrue(PlatformOptions::remindsBySms());

        $this->post(route('admin.messaging.resend', DB::table('message_logs')->value('id')))->assertSessionHasNoErrors();
        Notification::assertSentToTimes($owner, PlanEndingSoon::class, 2);
    }

    /** @return array{User, int} */
    private function shop(string $slug, int $endsInDays): array
    {
        auth()->guard('web')->logout();
        $owner = User::factory()->create(['phone' => User::query()->where('phone', '01712345678')->exists() ? null : '01712345678']);
        $this->flushSession()->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertSessionHasNoErrors();
        $tenant = (int) DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $this->term($tenant, startsAt: now()->subDays(20), endsAt: now()->addDays($endsInDays));

        return [$owner, $tenant];
    }

    private function term(int $tenant, Carbon $startsAt, Carbon $endsAt): void
    {
        $plan = DB::table('plans')->insertGetId([
            'code' => 'p'.DB::table('plans')->count(), 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00', 'term_days' => 30,
            'branch_limit' => 2, 'staff_limit' => 5, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => $startsAt, 'ends_at' => $endsAt,
            'terms_snapshot' => json_encode(['modules' => ['M12']]), 'created_at' => now(), 'updated_at' => now(),
        ]);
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
