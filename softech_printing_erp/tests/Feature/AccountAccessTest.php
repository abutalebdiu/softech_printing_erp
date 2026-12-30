<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\URL;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class AccountAccessTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_login_page_defaults_to_bangla_and_guest_can_change_language(): void
    {
        $this->withoutVite();

        $this->get(route('login'))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('Account', shouldExist: false)->where('mode', 'login')->where('locale', 'bn'));

        $this->from(route('login'))->put(route('language'), ['locale' => 'en'])
            ->assertRedirect(route('login'))->assertCookie('app_locale', 'en');

        $this->withCookie('app_locale', 'en')->get(route('login'))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('Account', shouldExist: false)->where('locale', 'en'));
    }

    public function test_registration_creates_pending_account_and_sends_verification(): void
    {
        Notification::fake();

        $this->post(route('register'), [
            'name' => 'Demo Owner',
            'email' => 'DEMO@EXAMPLE.TEST',
            'password' => 'test-passphrase-1',
            'password_confirmation' => 'test-passphrase-1',
            'district_id' => $this->district('Dhaka'),
            'upazila_id' => $this->upazila('Mirpur'),
            'address' => 'House 1, Road 2',
            'phone' => '01712345678',
            'name_bn' => 'ডেমো দোকান',
            'slug' => 'demo-shop',
            'business_type' => 'studio',
            'branch_name_bn' => 'প্রধান শাখা',
        ])->assertRedirect(route('verification.notice'));

        $user = User::query()->where('email', 'demo@example.test')->firstOrFail();
        $this->assertAuthenticatedAs($user);
        $this->assertDatabaseHas('users', ['id' => $user->id, 'status' => 'pending', 'locale' => 'bn', 'email_verified_at' => null, 'district_id' => $this->district('Dhaka'), 'upazila_id' => $this->upazila('Mirpur'), 'address' => 'House 1, Road 2']);
        $this->assertTrue(Hash::check('test-passphrase-1', $user->password));
        Notification::assertSentTo($user, VerifyEmail::class);
        $this->get(route('dashboard'))->assertRedirect(route('verification.notice'));
    }

    public function test_registration_needs_an_upazila_of_the_chosen_district_and_an_address(): void
    {
        $this->post(route('register'), [
            'name' => 'Demo Owner',
            'email' => 'demo@example.test',
            'password' => 'test-passphrase-1',
            'password_confirmation' => 'test-passphrase-1',
            'district_id' => $this->district('Feni'),
            'upazila_id' => $this->upazila('Mirpur'),
        ])->assertSessionHasErrors(['upazila_id', 'address'])->assertSessionDoesntHaveErrors('district_id');

        $this->assertDatabaseCount('users', 0);
    }

    public function test_matching_signed_link_activates_pending_account(): void
    {
        $user = User::factory()->unverified()->create();

        $this->actingAs($user)->get($this->verificationUrl($user))->assertRedirect(route('dashboard'));

        $this->assertDatabaseHas('users', ['id' => $user->id, 'status' => 'active']);
        $this->assertTrue($user->fresh()->hasVerifiedEmail());
    }

    public function test_another_accounts_signed_link_cannot_verify_the_signed_in_user(): void
    {
        $user = User::factory()->unverified()->create();
        $other = User::factory()->unverified()->create();

        $this->actingAs($user)->get($this->verificationUrl($other))->assertForbidden();

        $this->assertDatabaseCount('users', 2);
        $this->assertFalse($user->fresh()->hasVerifiedEmail());
        $this->assertFalse($other->fresh()->hasVerifiedEmail());
    }

    public function test_suspended_user_cannot_use_a_previously_issued_verification_link(): void
    {
        $user = User::factory()->unverified()->create(['status' => 'suspended']);

        $this->actingAs($user)->get($this->verificationUrl($user))->assertForbidden();

        $this->assertDatabaseHas('users', ['id' => $user->id, 'status' => 'suspended', 'email_verified_at' => null]);
    }

    public function test_pending_account_can_request_another_verification_email(): void
    {
        $user = User::factory()->unverified()->create();
        Notification::fake();

        $this->actingAs($user)->post(route('verification.send'))
            ->assertRedirect(route('verification.notice'))->assertSessionHas('status', 'verification-sent');

        Notification::assertSentTo($user, VerifyEmail::class);
    }

    public function test_verified_user_can_sign_in_change_language_and_sign_out(): void
    {
        $this->withoutVite();
        $user = User::factory()->create(['email' => 'demo@example.test']);

        $this->post(route('login'), ['email' => 'DEMO@EXAMPLE.TEST', 'password' => 'password'])
            ->assertRedirect(route('dashboard'));
        $this->assertAuthenticatedAs($user);
        $this->withCookie('app_locale', 'en')->get(route('dashboard'))
            ->assertInertia(fn (AssertableInertia $page) => $page->where('locale', 'bn'));

        $this->from(route('dashboard'))->put(route('language'), ['locale' => 'en'])
            ->assertRedirect(route('dashboard'));
        $this->assertDatabaseHas('users', ['id' => $user->id, 'locale' => 'en']);

        $this->post(route('logout'))->assertRedirect(route('home'));
        $this->assertGuest();
    }

    public function test_login_limits_repeated_failures_for_the_same_email_regardless_of_case(): void
    {
        User::factory()->create(['email' => 'limited@example.test']);

        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->from(route('login'))->post(route('login'), ['email' => 'limited@example.test', 'password' => 'wrong'])
                ->assertRedirect(route('login'))->assertSessionHasErrors('email');
        }

        $this->post(route('login'), ['email' => 'LIMITED@EXAMPLE.TEST', 'password' => 'password'])
            ->assertTooManyRequests();
        $this->assertGuest();
    }

    public function test_sign_out_from_an_inertia_page_navigates_to_the_public_home(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->post(route('logout'), [], ['X-Inertia' => 'true'])
            ->assertConflict()->assertHeader('X-Inertia-Location', route('home'));

        $this->assertGuest();
    }

    public function test_suspended_account_cannot_sign_in_with_a_valid_password(): void
    {
        $user = User::factory()->create(['status' => 'suspended']);

        $this->from(route('login'))->post(route('login'), ['email' => $user->email, 'password' => 'password'])
            ->assertRedirect(route('login'))->assertSessionHasErrors('email');

        $this->assertGuest();
    }

    private function verificationUrl(User $user): string
    {
        return URL::temporarySignedRoute('verification.verify', now()->addMinutes(10), [
            'id' => $user->getKey(),
            'hash' => sha1($user->getEmailForVerification()),
        ]);
    }

    private function district(string $name): int
    {
        return (int) DB::table('districts')->where('name_en', $name)->value('id');
    }

    private function upazila(string $name): int
    {
        return (int) DB::table('upazilas')->where('name_en', $name)->value('id');
    }
}
