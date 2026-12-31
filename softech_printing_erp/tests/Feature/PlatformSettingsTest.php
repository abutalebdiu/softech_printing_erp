<?php

namespace Tests\Feature;

use App\Models\User;
use App\PlatformOptions;
use App\StandardPlans;
use App\SubscriptionAccess;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\URL;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class PlatformSettingsTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Notification::fake();
        StandardPlans::publish();
    }

    public function test_only_the_platform_owner_changes_the_settings(): void
    {
        $url = route('admin.settings.index');
        $this->actingAs($this->platformUser(['platform_shop_reviewer' => true]))->get($url)->assertForbidden();
        $this->signInSuper();
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page->component('PlatformSettings', shouldExist: false)
            ->where('autoTrial', false)->where('emailCheck', true)->where('userApproval', false)->where('number', '01779325718'));
        $options = ['auto_trial' => true, 'email_check' => true, 'user_approval' => false];

        $this->put(route('admin.settings.update'), [...$options, 'number' => '12345'])->assertSessionHasErrors('number');
        $this->put(route('admin.settings.update'), [...$options, 'email_check' => false, 'user_approval' => true, 'number' => '+880 1712-345678'])
            ->assertSessionHasNoErrors()->assertRedirect($url);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page->where('autoTrial', true)->where('emailCheck', false)
            ->where('userApproval', true)->where('number', '01712345678'));
        $this->assertDatabaseHas('audit_logs', ['event_code' => 'platform.options_saved']);

        $this->put(route('admin.settings.update'), [...$options, 'auto_trial' => false, 'number' => ''])->assertSessionHasNoErrors();
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page->where('autoTrial', false)->where('emailCheck', true)
            ->where('userApproval', false)->where('number', ''));
    }

    public function test_with_email_verification_off_a_new_owner_goes_straight_in(): void
    {
        $this->switchOptions(autoTrial: true, emailCheck: false);
        $this->get(route('register'))->assertInertia(fn (AssertableInertia $page) => $page->where('emailCheck', false));

        $owner = $this->register(landsOn: 'dashboard');

        $this->assertTrue($owner->hasVerifiedEmail());
        $this->assertSame('active', $owner->status);
        $this->assertDatabaseHas('tenants', ['slug' => 'new-studio', 'status' => 'active']);
        Notification::assertNotSentTo($owner, VerifyEmail::class);
    }

    public function test_an_account_left_waiting_gets_in_once_email_verification_is_off(): void
    {
        $owner = $this->register();
        $blocked = User::factory()->unverified()->create(['status' => 'suspended']);
        $this->actingAs($owner)->get(route('dashboard'))->assertRedirect(route('verification.notice'));

        $this->switchOptions(emailCheck: false);

        $this->actingAs($owner->fresh())->get(route('verification.notice'))->assertRedirect(route('dashboard'));
        $this->assertTrue($owner->fresh()->hasVerifiedEmail());
        // Without automatic approval the shop still waits for the platform.
        $this->assertDatabaseHas('tenants', ['slug' => 'new-studio', 'status' => 'pending']);
        $this->actingAs($blocked)->get(route('verification.notice'))->assertForbidden();
        $this->assertFalse($blocked->fresh()->hasVerifiedEmail());
    }

    public function test_with_automatic_approval_a_trial_shop_opens_once_the_email_is_verified(): void
    {
        $this->switchAutomaticApproval(true);
        $this->get(route('register'))->assertInertia(fn (AssertableInertia $page) => $page->where('autoTrial', true));
        $owner = $this->register();
        $tenant = DB::table('tenants')->where('slug', 'new-studio');
        // Nobody reads the address yet, so the shop still waits.
        $this->assertSame('pending', $tenant->value('status'));

        $this->verify($owner);

        $id = (int) $tenant->value('id');
        $this->assertSame('active', $tenant->value('status'));
        $term = SubscriptionAccess::effective($id);
        $this->assertSame('trial', $term->state);
        $this->assertSame(14, SubscriptionAccess::daysLeft($term));
        $this->assertTrue(DB::table('services')->where('tenant_id', $id)->exists());
        $entry = DB::table('audit_logs')->where('tenant_id', $id)->where('event_code', 'tenant.verified')->sole();
        $this->assertNull($entry->user_id);
        $this->assertTrue(json_decode($entry->changes, true)['automatic']);
    }

    public function test_without_automatic_approval_or_with_a_payment_the_shop_waits_for_the_platform(): void
    {
        $this->verify($this->register());
        $this->assertDatabaseHas('tenants', ['slug' => 'new-studio', 'status' => 'pending']);

        $this->switchAutomaticApproval(true);
        $this->verify($this->register([
            'email' => 'payer@example.test', 'phone' => '01812345678', 'slug' => 'paid-studio', 'plan_code' => StandardPlans::PREMIUM,
            'wallet' => 'bkash', 'sender_number' => '01700000000', 'transaction_ref' => 'ABC123', 'expected_amount' => '299.00',
        ]));
        $this->assertDatabaseHas('tenants', ['slug' => 'paid-studio', 'status' => 'pending']);
        $this->assertDatabaseHas('subscription_payments', ['state' => 'pending', 'submitted_ref' => 'ABC123']);
    }

    public function test_a_verified_owner_opens_another_trial_shop_at_once(): void
    {
        $this->switchAutomaticApproval(true);
        $owner = $this->register();
        $this->verify($owner);

        $this->actingAs($owner->fresh())->post(route('shops.register'), [
            'name_bn' => 'আরেক দোকান', 'slug' => 'second-shop', 'business_type' => 'computer_shop', 'branch_name_bn' => 'প্রধান শাখা', 'plan_code' => StandardPlans::TRIAL,
        ])->assertSessionHasNoErrors();

        $this->assertDatabaseHas('tenants', ['slug' => 'second-shop', 'status' => 'active']);
    }

    public function test_an_address_verified_by_resetting_the_password_opens_the_shop_too(): void
    {
        $this->switchAutomaticApproval(true);
        $owner = $this->register();
        auth()->guard('web')->logout();

        $this->flushSession()->post(route('password.update'), [
            'token' => Password::createToken($owner), 'email' => $owner->email, 'password' => '123456', 'password_confirmation' => '123456',
        ])->assertSessionHasNoErrors();

        $this->assertDatabaseHas('tenants', ['slug' => 'new-studio', 'status' => 'active']);
    }

    public function test_the_support_whatsapp_number_is_on_the_website_and_in_the_shop(): void
    {
        $chat = 'https://wa.me/8801779325718';
        $this->get(route('site.home', 'bn'))->assertSee('href="'.$chat.'"', false);
        $this->get(route('login'))->assertInertia(fn (AssertableInertia $page) => $page->where('site.whatsApp.href', $chat));
        $this->actingAs(User::factory()->create())->get(route('dashboard'))
            ->assertInertia(fn (AssertableInertia $page) => $page->where('supportWhatsApp', $chat));

        $this->switchAutomaticApproval(false, '01712345678');
        $this->get(route('site.pricing', 'en'))->assertSee('href="https://wa.me/8801712345678"', false)->assertDontSee($chat);

        $this->switchAutomaticApproval(false, '');
        $this->get(route('site.home', 'bn'))->assertDontSee('wa.me');
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('supportWhatsApp', null));
    }

    private function switchAutomaticApproval(bool $on, string $number = PlatformOptions::WHATSAPP): void
    {
        $this->switchOptions(autoTrial: $on, number: $number);
    }

    private function switchOptions(bool $autoTrial = false, bool $emailCheck = true, string $number = PlatformOptions::WHATSAPP): void
    {
        PlatformOptions::save($autoTrial, $emailCheck, false, $number, (int) $this->platformUser(['platform_super_admin' => true])->getKey());
    }

    /** @param array<string, mixed> $values */
    private function register(array $values = [], string $landsOn = 'verification.notice'): User
    {
        auth()->guard('web')->logout();
        $area = DB::table('upazilas')->where('name_en', 'Mirpur')->first();
        $application = [
            'name' => 'New Owner', 'email' => 'owner@example.test', 'phone' => '01712345678', 'password' => '123456', 'password_confirmation' => '123456',
            'district_id' => $area->district_id, 'upazila_id' => $area->id, 'address' => 'House 1',
            'name_bn' => 'নতুন স্টুডিও', 'slug' => 'new-studio', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা', 'plan_code' => StandardPlans::TRIAL,
            ...$values,
        ];
        $this->flushSession()->post(route('register'), $application)->assertSessionHasNoErrors()->assertRedirect(route($landsOn));

        return User::query()->where('email', $application['email'])->sole();
    }

    private function verify(User $user): void
    {
        $this->actingAs($user)->get(URL::temporarySignedRoute('verification.verify', now()->addHour(), [
            'id' => $user->getKey(), 'hash' => sha1($user->getEmailForVerification()),
        ]))->assertRedirect(route('dashboard'));
    }

    /** @param array<string, bool> $capabilities */
    private function platformUser(array $capabilities): User
    {
        return User::factory()->create([...$capabilities, 'two_factor_secret' => (new Google2FA)->generateSecretKey()]);
    }

    private function signInSuper(): void
    {
        $super = $this->platformUser(['platform_super_admin' => true]);
        $otp = (new Google2FA)->getCurrentOtp($super->two_factor_secret);
        $this->flushSession()->actingAs($super)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $otp])
            ->assertSessionHasNoErrors()->assertRedirect();
        $this->actingAs($super->fresh());
    }
}
