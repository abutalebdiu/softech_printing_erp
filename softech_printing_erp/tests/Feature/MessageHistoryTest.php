<?php

namespace Tests\Feature;

use App\MessageLog;
use App\Messaging;
use App\Models\User;
use App\StaffManagement;
use App\StandardPlans;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class MessageHistoryTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Http::preventStrayRequests();
        StandardPlans::publish();
    }

    public function test_a_verification_mail_is_recorded_without_its_link_and_can_be_sent_again(): void
    {
        Notification::fake();
        $user = User::factory()->unverified()->create(['status' => 'pending']);
        $this->actingAs($user)->post(route('verification.send'));

        $entry = DB::table('message_logs')->sole();
        $this->assertSame(['mail', 'verify', $user->email], [$entry->channel, $entry->kind, $entry->recipient]);
        $this->assertSame((int) $user->id, (int) $entry->user_id);
        $this->assertTrue((bool) $entry->sent);
        $this->assertStringNotContainsString('http', (string) json_encode($entry));

        $this->signInSuper();
        $this->get(route('admin.messaging.history'))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('PlatformMessages', shouldExist: false)->where('messages.data.0.recipient', $user->email)
            ->where('messages.data.0.sent', true)->where('messages.data.0.resendUrl', route('admin.messaging.resend', $entry->id)));
        $this->post(route('admin.messaging.resend', $entry->id))->assertSessionHasNoErrors()->assertSessionHas('status', __('messaging.resent'));
        $this->assertSame(2, DB::table('message_logs')->where('kind', 'verify')->count());
        $this->assertDatabaseHas('audit_logs', ['event_code' => 'platform.message_resent']);

        $user->markEmailAsVerified();
        $this->post(route('admin.messaging.resend', $entry->id))->assertSessionHasErrors(['message' => __('messaging.resend_verified', ['reason' => ''])]);
        $this->assertSame(2, DB::table('message_logs')->count());
    }

    public function test_a_mail_the_server_does_not_take_is_recorded_and_registration_still_succeeds(): void
    {
        // Nothing listens on this port, so the connection is refused.
        Messaging::save('mail', [
            'enabled' => true, 'host' => '127.0.0.1', 'port' => 1, 'username' => 'no-reply@example.test', 'password' => 'secret', 'from' => '',
        ], (int) User::factory()->create()->id);

        $this->post(route('register'), $this->application())->assertSessionHasNoErrors()->assertRedirect(route('verification.notice'));

        $entry = DB::table('message_logs')->where('kind', 'verify')->sole();
        $this->assertFalse((bool) $entry->sent);
        $this->assertNotEmpty($entry->error);
        $this->assertDatabaseHas('users', ['email' => 'owner@example.test']);
    }

    public function test_a_mail_that_only_went_to_the_log_file_counts_as_not_sent(): void
    {
        config(['mail.default' => 'log']);
        $user = User::factory()->unverified()->create(['status' => 'pending']);
        $this->actingAs($user)->post(route('verification.send'));

        $this->assertDatabaseHas('message_logs', ['sent' => false, 'error' => MessageLog::MAIL_OFF]);
        $this->assertSame(__('messaging.mail_off'), MessageLog::reason(MessageLog::MAIL_OFF));
        // Sending it again does not claim that it went.
        $this->signInSuper();
        $this->post(route('admin.messaging.resend', DB::table('message_logs')->value('id')))
            ->assertSessionHasErrors(['message' => __('messaging.resend_failed', ['reason' => __('messaging.mail_off')])]);
    }

    public function test_a_refused_password_code_shows_why_and_a_new_code_can_be_sent(): void
    {
        $user = User::factory()->create(['phone' => '01712345678']);
        Messaging::save('sms', ['enabled' => true, 'api_key' => 'key-1', 'sender_id' => 'sender'], (int) $user->id);
        Http::fake(['bulksmsbd.net/*' => Http::sequence()->push(['response_code' => 1007])->push(['response_code' => 202])]);

        $this->post(route('password.sms'), ['phone' => '01712345678'])->assertRedirect(route('password.code'));
        $entry = DB::table('message_logs')->sole();
        $this->assertSame(['sms', 'password_code', '01712345678', 'sms:1007'], [$entry->channel, $entry->kind, $entry->recipient, $entry->error]);

        $this->signInSuper();
        $this->get(route('admin.messaging.history', ['channel' => 'sms', 'result' => 'failed']))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('messages.data', 1)->where('messages.data.0.error', trans('messaging.sms_codes')[1007]));
        $this->post(route('admin.messaging.resend', $entry->id))->assertSessionHasNoErrors();

        $this->assertDatabaseHas('message_logs', ['kind' => 'password_code', 'sent' => true]);
        Http::assertSentCount(2);
        Http::assertSent(fn (Request $request): bool => preg_match('/[0-9]{6}/', $request['message']) === 1);
    }

    public function test_a_password_reset_mail_is_recorded_and_can_be_sent_again(): void
    {
        Notification::fake();
        $user = User::factory()->create();
        $this->post(route('password.email'), ['email' => $user->email])->assertSessionHasNoErrors();
        $entry = DB::table('message_logs')->where('kind', 'password_reset')->sole();

        $this->signInSuper();
        $this->post(route('admin.messaging.resend', $entry->id))->assertSessionHasNoErrors();

        $this->assertSame(2, DB::table('message_logs')->where('kind', 'password_reset')->count());
    }

    public function test_a_staff_invitation_is_sent_again_only_while_the_invitation_stands(): void
    {
        Notification::fake();
        $this->post(route('register'), $this->application());
        $tenant = (int) DB::table('tenants')->value('id');
        $staff = User::factory()->unverified()->create(['status' => 'pending']);
        $membership = DB::table('memberships')->insertGetId([
            'tenant_id' => $tenant, 'user_id' => $staff->id, 'status' => 'invited', 'all_branches' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
        StaffManagement::mailInvitation($staff, $tenant);
        $entry = DB::table('message_logs')->where('kind', 'staff_invitation')->sole();
        $this->assertSame($tenant, (int) $entry->tenant_id);

        $this->signInSuper();
        $this->post(route('admin.messaging.resend', $entry->id))->assertSessionHasNoErrors();
        DB::table('memberships')->where('id', $membership)->update(['status' => 'revoked']);
        $this->post(route('admin.messaging.resend', $entry->id))->assertSessionHasErrors(['message' => __('messaging.resend_gone', ['reason' => ''])]);

        $this->assertSame(2, DB::table('message_logs')->where('kind', 'staff_invitation')->count());
    }

    public function test_only_the_platform_owner_reads_the_history(): void
    {
        MessageLog::record(MessageLog::SMS, 'test', '01712345678', null, null, null);
        $id = DB::table('message_logs')->value('id');

        $this->actingAs(User::factory()->create(['platform_shop_reviewer' => true]));
        $this->get(route('admin.messaging.history'))->assertForbidden();
        $this->post(route('admin.messaging.resend', $id))->assertForbidden();
    }

    /** @return array<string, mixed> */
    private function application(): array
    {
        $area = DB::table('upazilas')->where('name_en', 'Mirpur')->first();

        return [
            'name' => 'New Owner', 'email' => 'owner@example.test', 'phone' => '01712345678', 'password' => '123456', 'password_confirmation' => '123456',
            'district_id' => $area->district_id, 'upazila_id' => $area->id, 'address' => 'House 1',
            'name_bn' => 'নতুন স্টুডিও', 'slug' => 'new-studio', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা', 'plan_code' => StandardPlans::TRIAL,
        ];
    }

    private function signInSuper(): void
    {
        auth()->guard('web')->logout();
        $super = User::factory()->create(['platform_super_admin' => true, 'two_factor_secret' => (new Google2FA)->generateSecretKey()]);
        $otp = (new Google2FA)->getCurrentOtp($super->two_factor_secret);
        $this->flushSession()->actingAs($super)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $otp])
            ->assertSessionHasNoErrors()->assertRedirect();
        $this->actingAs($super->fresh());
    }
}
