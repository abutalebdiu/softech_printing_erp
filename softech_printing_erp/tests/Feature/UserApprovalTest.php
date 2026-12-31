<?php

namespace Tests\Feature;

use App\Messaging;
use App\Models\User;
use App\PlatformOptions;
use App\StandardPlans;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\URL;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class UserApprovalTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Notification::fake();
        Http::preventStrayRequests();
        StandardPlans::publish();
    }

    public function test_approval_is_off_until_it_is_switched_on(): void
    {
        $owner = $this->registerAndVerify();

        $this->assertFalse($owner->awaiting_approval);
        $this->actingAs($owner)->get(route('approval.notice'))->assertRedirect(route('dashboard'));
    }

    public function test_a_new_account_waits_until_the_platform_owner_approves_it(): void
    {
        $this->switchApproval(true, autoTrial: true);
        $owner = $this->registerAndVerify();

        $this->actingAs($owner)->get(route('dashboard'))->assertRedirect(route('approval.notice'));
        $this->get(route('approval.notice'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('mode', 'waiting')->where('shopMenu', null));
        // Automatic approval of the trial waits for the account.
        $this->assertDatabaseHas('tenants', ['slug' => 'new-studio', 'status' => 'pending']);

        $this->signInSuper();
        $this->get(route('admin.customers.index', ['state' => 'waiting']))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('customers.data', 1)->where('customers.data.0.state', 'waiting')->where('customers.data.0.actions.0.name', 'approve'));
        $this->post(route('admin.customers.action', [$owner->id, 'approve']))->assertSessionHas('status', __('accounts.done.approve'));

        $this->assertFalse($owner->fresh()->awaiting_approval);
        $this->assertDatabaseHas('tenants', ['slug' => 'new-studio', 'status' => 'active']);
        $this->assertDatabaseHas('audit_logs', ['event_code' => 'user.approved']);
        $this->actingAs($owner->fresh())->get(route('approval.notice'))->assertRedirect(route('dashboard'));
    }

    public function test_approving_the_shop_lets_its_owner_in_and_texts_them(): void
    {
        $this->switchApproval(true);
        $owner = $this->registerAndVerify();
        Messaging::save('sms', ['enabled' => true, 'api_key' => 'key-1', 'sender_id' => 'sender'], (int) $owner->id);
        Http::fake(['bulksmsbd.net/*' => Http::response(['response_code' => 202])]);

        $this->signInSuper();
        $this->post(route('admin.requests.approve', 'new-studio'))->assertSessionHasNoErrors();

        $this->assertFalse($owner->fresh()->awaiting_approval);
        $this->assertDatabaseHas('tenants', ['slug' => 'new-studio', 'status' => 'active']);
        Http::assertSentCount(1);
        Http::assertSent(fn (Request $request): bool => $request['number'] === '8801712345678'
            && $request['message'] === trans('messaging.shop_approved_sms', [], 'bn'));
        $this->assertDatabaseHas('message_logs', ['channel' => 'sms', 'kind' => 'shop_approved', 'sent' => true]);
    }

    public function test_switching_approval_off_holds_nobody(): void
    {
        $this->switchApproval(true);
        $owner = $this->registerAndVerify();
        $this->switchApproval(false);

        $this->actingAs($owner)->get(route('approval.notice'))->assertRedirect(route('dashboard'));
    }

    public function test_the_platform_owner_verifies_an_email_and_stops_and_restarts_an_account(): void
    {
        $user = User::factory()->unverified()->create(['status' => 'pending']);
        $action = fn (string $name, ?User $on = null) => $this->post(route('admin.customers.action', [($on ?? $user)->id, $name]));

        // A shop reviewer may read the list, and no more.
        $this->signInPlatform(['platform_shop_reviewer' => true]);
        $this->get(route('admin.customers.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('customers.data.0.actions', []));
        $action('verify-email')->assertForbidden();
        $this->assertFalse($user->fresh()->hasVerifiedEmail());

        $super = $this->signInSuper();
        $action('resend-verification')->assertSessionHasNoErrors();
        $this->assertDatabaseHas('message_logs', ['kind' => 'verify', 'user_id' => $user->id]);
        $action('verify-email')->assertSessionHasNoErrors();
        $this->assertTrue($user->fresh()->hasVerifiedEmail());
        $this->assertSame('active', $user->fresh()->status);

        $action('suspend')->assertSessionHasNoErrors();
        $this->assertSame('suspended', $user->fresh()->status);
        $action('suspend', $super)->assertSessionHasErrors('account');
        $action('reactivate')->assertSessionHasNoErrors();
        $this->assertSame('active', $user->fresh()->status);
        foreach (['user.email_verified', 'user.suspended', 'user.reactivated'] as $event) {
            $this->assertDatabaseHas('audit_logs', ['event_code' => $event, 'user_id' => $super->id]);
        }

        $action('suspend')->assertSessionHasNoErrors();
        $this->actingAs($user->fresh())->get(route('dashboard'))->assertForbidden();
    }

    private function switchApproval(bool $on, bool $autoTrial = false): void
    {
        PlatformOptions::save($autoTrial, true, $on, PlatformOptions::WHATSAPP, (int) User::factory()->create()->id);
    }

    private function registerAndVerify(): User
    {
        $area = DB::table('upazilas')->where('name_en', 'Mirpur')->first();
        $this->flushSession()->post(route('register'), [
            'name' => 'New Owner', 'email' => 'owner@example.test', 'phone' => '01712345678', 'password' => '123456', 'password_confirmation' => '123456',
            'district_id' => $area->district_id, 'upazila_id' => $area->id, 'address' => 'House 1',
            'name_bn' => 'নতুন স্টুডিও', 'slug' => 'new-studio', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা', 'plan_code' => StandardPlans::TRIAL,
        ])->assertSessionHasNoErrors();
        $user = User::query()->where('email', 'owner@example.test')->sole();
        $this->actingAs($user)->get(URL::temporarySignedRoute('verification.verify', now()->addHour(), [
            'id' => $user->id, 'hash' => sha1($user->email),
        ]))->assertRedirect(route('dashboard'));

        return $user->fresh();
    }

    private function signInSuper(): User
    {
        return $this->signInPlatform(['platform_super_admin' => true]);
    }

    /** @param array<string, bool> $capabilities */
    private function signInPlatform(array $capabilities): User
    {
        auth()->guard('web')->logout();
        $member = User::factory()->create([...$capabilities, 'two_factor_secret' => (new Google2FA)->generateSecretKey()]);
        $otp = (new Google2FA)->getCurrentOtp($member->two_factor_secret);
        $this->flushSession()->actingAs($member)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $otp])
            ->assertSessionHasNoErrors()->assertRedirect();
        $this->actingAs($member->fresh());

        return $member;
    }
}
