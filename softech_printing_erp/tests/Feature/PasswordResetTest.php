<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Illuminate\Testing\TestResponse;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class PasswordResetTest extends TestCase
{
    use LazilyRefreshDatabase;

    private const NEW_PASSWORD = 'A-new-long-password-9';

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_a_signed_in_person_changes_their_password_and_other_devices_are_signed_out(): void
    {
        config(['session.driver' => 'database']);
        $user = User::factory()->create(['password' => 'the-old-password-1']);
        DB::table('sessions')->insert(['id' => 'another-device', 'user_id' => $user->id, 'payload' => '', 'last_activity' => now()->timestamp]);
        Password::broker()->createToken($user);
        $url = route('account.password.update');
        $next = ['password' => 'a-brand-new-password-2', 'password_confirmation' => 'a-brand-new-password-2'];

        $this->put($url, $next)->assertRedirect(route('login'));
        $this->actingAs($user)->get(route('account.password.edit'))->assertOk();
        $this->put($url, [...$next, 'current_password' => 'not-the-password'])->assertSessionHasErrors('current_password');
        $this->put($url, ['current_password' => 'the-old-password-1', 'password' => 'the-old-password-1', 'password_confirmation' => 'the-old-password-1'])
            ->assertSessionHasErrors('password');
        $this->put($url, ['current_password' => 'the-old-password-1', 'password' => 'short', 'password_confirmation' => 'short'])->assertSessionHasErrors('password');
        $this->assertTrue(Hash::check('the-old-password-1', $user->fresh()->password));

        $this->put($url, [...$next, 'current_password' => 'the-old-password-1'])->assertSessionHasNoErrors()
            ->assertRedirect(route('account.password.edit'))->assertSessionHas('status', 'password-changed');

        $this->assertTrue(Hash::check('a-brand-new-password-2', $user->fresh()->password));
        $this->assertDatabaseMissing('sessions', ['id' => 'another-device']);
        $this->assertDatabaseMissing('password_reset_tokens', ['email' => $user->email]);
        $this->assertDatabaseHas('audit_logs', ['event_code' => 'account.password_changed', 'user_id' => $user->id]);
        $this->assertAuthenticatedAs($user->fresh());
    }

    public function test_the_pages_are_for_people_who_are_signed_out(): void
    {
        $this->get(route('login'))->assertOk()->assertInertia(fn (AssertableInertia $page) => $page->where('links.forgot', route('password.request')));
        $this->get(route('password.request'))->assertOk()->assertInertia(fn (AssertableInertia $page) => $page->component('Account')->where('mode', 'forgot'));
        $token = str_repeat('a', 64);
        $this->get(route('password.reset', ['token' => $token, 'email' => 'person@example.test']))->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')->assertHeader('Referrer-Policy', 'no-referrer')
            ->assertInertia(fn (AssertableInertia $page) => $page->where('mode', 'reset')->where('token', $token)->where('email', 'person@example.test'));
        $this->get('/reset-password/not-a-token')->assertNotFound();

        $this->actingAs(User::factory()->create());
        $this->get(route('password.request'))->assertRedirect();
        $this->get(route('password.reset', ['token' => $token]))->assertRedirect();
        $this->post(route('password.email'), ['email' => 'person@example.test'])->assertRedirect();
    }

    public function test_a_link_goes_to_a_person_who_can_sign_in_and_every_address_gets_the_same_answer(): void
    {
        Notification::fake();
        $user = User::factory()->create(['email' => 'owner@example.test', 'status' => 'active']);
        $suspended = User::factory()->create(['email' => 'suspended@example.test', 'status' => 'suspended']);

        $this->post(route('password.email'), ['email' => 'Owner@Example.test'])
            ->assertRedirect(route('password.request'))->assertSessionHas('status', 'reset-link-sent')->assertSessionHasNoErrors();
        Notification::assertSentTo($user, ResetPassword::class);

        foreach (['nobody@example.test', 'suspended@example.test'] as $address) {
            $this->post(route('password.email'), ['email' => $address])
                ->assertRedirect(route('password.request'))->assertSessionHas('status', 'reset-link-sent')->assertSessionHasNoErrors();
        }
        Notification::assertSentTo($user, ResetPassword::class, 1);
        Notification::assertNotSentTo($suspended, ResetPassword::class);
        Notification::assertCount(1);
        $this->assertDatabaseCount('password_reset_tokens', 1);

        $this->post(route('password.email'), ['email' => 'not an address'])->assertSessionHasErrors('email');
    }

    public function test_asking_for_links_is_limited(): void
    {
        Notification::fake();
        for ($attempt = 1; $attempt <= 6; $attempt++) {
            $this->post(route('password.email'), ['email' => 'person'.$attempt.'@example.test'])->assertRedirect();
        }
        $this->post(route('password.email'), ['email' => 'person7@example.test'])->assertTooManyRequests();
    }

    public function test_the_mail_is_in_the_language_of_the_account_and_its_link_opens_the_reset_page(): void
    {
        Notification::fake();
        $user = User::factory()->create(['email' => 'bn@example.test', 'status' => 'active', 'locale' => 'bn']);
        $this->post(route('password.email'), ['email' => 'bn@example.test']);

        Notification::assertSentTo($user, ResetPassword::class, function (ResetPassword $notification) use ($user): bool {
            $mail = $notification->toMail($user);
            $this->assertSame(__('Reset your password', [], 'bn'), $mail->subject);
            $this->assertNotSame('Reset your password', $mail->subject);
            $url = $mail->actionUrl;
            $this->assertStringStartsWith(url('/reset-password/'), $url);
            $this->assertStringContainsString('email=bn%40example.test', $url);

            return true;
        });
        foreach (['Reset your password', 'You are receiving this email because we received a password reset request for your account.', 'Reset Password',
            'This password reset link will expire in :count minutes.', 'If you did not request a password reset, no further action is required.'] as $line) {
            $this->assertNotSame($line, __($line, [], 'bn'), $line);
        }
    }

    public function test_a_valid_link_sets_a_new_password_once_and_signs_out_everywhere(): void
    {
        $user = User::factory()->create(['email' => 'reset@example.test', 'status' => 'active', 'password' => 'The-old-password-1']);
        $rememberToken = $user->remember_token = 'old-remember-token';
        $user->save();
        config(['session.driver' => 'database']);
        DB::table('sessions')->insert([
            ['id' => 'other-device', 'user_id' => $user->id, 'ip_address' => '127.0.0.1', 'user_agent' => 'x', 'payload' => 'x', 'last_activity' => time()],
            ['id' => 'someone-else', 'user_id' => User::factory()->create()->id, 'ip_address' => '127.0.0.1', 'user_agent' => 'x', 'payload' => 'x', 'last_activity' => time()],
        ]);
        $token = Password::createToken($user);
        $this->assertSame(64, strlen($token));

        $this->post(route('password.update'), [
            'token' => $token, 'email' => 'RESET@example.test', 'password' => self::NEW_PASSWORD, 'password_confirmation' => self::NEW_PASSWORD,
        ])->assertRedirect(route('login'))->assertSessionHas('status', 'password-reset')->assertSessionHasNoErrors();

        $user->refresh();
        $this->assertTrue(Hash::check(self::NEW_PASSWORD, $user->password));
        $this->assertNotSame($rememberToken, $user->remember_token);
        $this->assertDatabaseCount('password_reset_tokens', 0);
        $this->assertDatabaseMissing('sessions', ['id' => 'other-device']);
        $this->assertDatabaseHas('sessions', ['id' => 'someone-else']);
        $this->assertGuest();

        $this->post(route('password.update'), [
            'token' => $token, 'email' => 'reset@example.test', 'password' => 'Yet-another-password-2', 'password_confirmation' => 'Yet-another-password-2',
        ])->assertSessionHasErrors(['email' => __('password_reset.invalid_link')]);
        $this->assertTrue(Hash::check(self::NEW_PASSWORD, $user->fresh()->password));

        $this->post(route('login'), ['email' => 'reset@example.test', 'password' => 'The-old-password-1'])->assertSessionHasErrors('email');
        $this->post(route('login'), ['email' => 'reset@example.test', 'password' => self::NEW_PASSWORD])->assertRedirect()->assertSessionHasNoErrors();
        $this->assertAuthenticatedAs($user);
    }

    public function test_a_wrong_expired_or_other_persons_link_changes_nothing(): void
    {
        $user = User::factory()->create(['email' => 'safe@example.test', 'status' => 'active', 'password' => 'The-old-password-1']);
        $other = User::factory()->create(['email' => 'other@example.test', 'status' => 'active']);
        $token = Password::createToken($user);
        $attempt = fn (string $token, string $email): TestResponse => $this->post(route('password.update'), [
            'token' => $token, 'email' => $email, 'password' => self::NEW_PASSWORD, 'password_confirmation' => self::NEW_PASSWORD,
        ]);

        $attempt(str_repeat('0', 64), 'safe@example.test')->assertSessionHasErrors(['email' => __('password_reset.invalid_link')]);
        $attempt($token, 'other@example.test')->assertSessionHasErrors(['email' => __('password_reset.invalid_link')]);
        $attempt($token, 'nobody@example.test')->assertSessionHasErrors(['email' => __('password_reset.invalid_link')]);

        $this->travel(61)->minutes();
        $attempt($token, 'safe@example.test')->assertSessionHasErrors(['email' => __('password_reset.invalid_link')]);
        $this->travelBack();

        $user->forceFill(['status' => 'suspended'])->save();
        $attempt($token, 'safe@example.test')->assertSessionHasErrors(['email' => __('password_reset.invalid_link')]);

        $this->assertTrue(Hash::check('The-old-password-1', $user->fresh()->password));
        $this->assertFalse(Hash::check(self::NEW_PASSWORD, $other->fresh()->password));
    }

    public function test_a_weak_password_is_refused_and_the_link_stays_usable(): void
    {
        $user = User::factory()->create(['email' => 'weak@example.test', 'status' => 'active', 'password' => 'The-old-password-1']);
        $token = Password::createToken($user);
        $send = fn (array $password): TestResponse => $this->post(route('password.update'), ['token' => $token, 'email' => 'weak@example.test', ...$password]);

        $send(['password' => 'short', 'password_confirmation' => 'short'])->assertSessionHasErrors('password');
        $send(['password' => self::NEW_PASSWORD, 'password_confirmation' => 'Different-password-9'])->assertSessionHasErrors('password');
        $send(['password' => str_repeat('a', 73), 'password_confirmation' => str_repeat('a', 73)])->assertSessionHasErrors('password');
        $send(['password' => 'valid-password-'."\0".'x', 'password_confirmation' => 'valid-password-'."\0".'x'])->assertSessionHasErrors('password');
        $this->assertTrue(Hash::check('The-old-password-1', $user->fresh()->password));

        $send(['password' => self::NEW_PASSWORD, 'password_confirmation' => self::NEW_PASSWORD])->assertRedirect(route('login'));
        $this->assertTrue(Hash::check(self::NEW_PASSWORD, $user->fresh()->password));
    }
}
