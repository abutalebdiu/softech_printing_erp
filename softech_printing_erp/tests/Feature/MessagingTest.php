<?php

namespace Tests\Feature;

use App\Messaging;
use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class MessagingTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Http::preventStrayRequests();
    }

    public function test_only_the_platform_owner_sets_up_mail_and_the_password_is_kept_secret(): void
    {
        $url = route('admin.messaging.index');
        $this->actingAs(User::factory()->create(['platform_shop_reviewer' => true]))->get($url)->assertForbidden();
        $this->signInSuper();
        $mail = [
            'enabled' => true, 'host' => 'mail.example.test', 'port' => '৪৬৫', 'username' => 'no-reply@example.test',
            'password' => 'mail-secret-1', 'from' => '',
        ];

        $this->put(route('admin.messaging.mail'), [...$mail, 'password' => ''])->assertSessionHasErrors('password');
        $this->put(route('admin.messaging.mail'), [...$mail, 'username' => 'apikey'])->assertSessionHasErrors('from');
        $this->put(route('admin.messaging.mail'), $mail)->assertSessionHasNoErrors()->assertRedirect($url);

        $stored = DB::table('platform_settings')->where('name', 'mail.password')->value('value');
        $this->assertStringNotContainsString('mail-secret-1', $stored);
        $this->assertStringNotContainsString('mail-secret-1', (string) DB::table('audit_logs')->pluck('changes')->implode(' '));
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page->component('PlatformMessaging', shouldExist: false)
            ->where('mail.host', 'mail.example.test')->where('mail.port', 465)->where('mail.hasPassword', true)->missing('mail.password'));

        // Left blank, the saved password stays.
        $this->put(route('admin.messaging.mail'), [...$mail, 'password' => '', 'host' => 'smtp.example.test'])->assertSessionHasNoErrors();
        $this->assertSame('mail-secret-1', Messaging::mail()['password']);

        Messaging::applyMail();
        $this->assertSame('smtp', config('mail.default'));
        $this->assertSame(['smtps', 'smtp.example.test', 465, 'mail-secret-1'], [
            config('mail.mailers.smtp.scheme'), config('mail.mailers.smtp.host'), config('mail.mailers.smtp.port'), config('mail.mailers.smtp.password'),
        ]);
        $this->assertSame('no-reply@example.test', config('mail.from.address'));
    }

    public function test_the_test_sms_goes_through_bulk_sms_bd_and_its_refusal_is_shown(): void
    {
        Http::fake(['bulksmsbd.net/*' => Http::sequence()
            ->push(['response_code' => 202])->push(['response_code' => 1007])]);
        $this->signInSuper();
        $this->post(route('admin.messaging.sms-test'), ['to' => '01712345678'])->assertSessionHasErrors('to');
        $this->put(route('admin.messaging.sms'), ['enabled' => true, 'api_key' => 'key-1', 'sender_id' => '8809600000000'])->assertSessionHasNoErrors();

        $this->post(route('admin.messaging.sms-test'), ['to' => '+880 1712-345678'])->assertSessionHasNoErrors();
        Http::assertSent(fn (Request $request): bool => $request->method() === 'POST' && $request->url() === 'https://bulksmsbd.net/api/smsapi'
            && $request['api_key'] === 'key-1' && $request['senderid'] === '8809600000000' && $request['number'] === '8801712345678');

        $this->post(route('admin.messaging.sms-test'), ['to' => '01712345678'])
            ->assertSessionHasErrors(['to' => __('messaging.sms_failed', ['reason' => trans('messaging.sms_codes')[1007]])]);
    }

    public function test_a_forgotten_password_is_replaced_with_the_code_sent_to_the_mobile_number(): void
    {
        $user = User::factory()->create(['phone' => '01712345678', 'password' => 'the-old-password']);
        // Without a gateway there is no such way in.
        $this->post(route('password.sms'), ['phone' => '01712345678'])->assertNotFound();
        Messaging::save('sms', ['enabled' => true, 'api_key' => 'key-1', 'sender_id' => 'sender'], $user->id);
        $codes = [];
        Http::fake(function (Request $request) use (&$codes) {
            preg_match('/[0-9]{6}/', $request['message'], $found);
            $codes[] = $found[0];

            return Http::response(['response_code' => 202]);
        });
        $change = fn (string $code) => $this->post(route('password.code.reset'), ['code' => $code, 'password' => '123456', 'password_confirmation' => '123456']);

        // A number without an account is answered the same way, and nothing is sent.
        $this->post(route('password.sms'), ['phone' => '01812345678'])->assertRedirect(route('password.code'));
        $this->assertCount(0, $codes);

        $this->post(route('password.sms'), ['phone' => '+8801712345678'])->assertRedirect(route('password.code'));
        $this->assertCount(1, $codes);
        $this->get(route('password.code'))->assertInertia(fn (AssertableInertia $page) => $page->where('mode', 'code')->where('phone', '01712345678'));
        $this->post(route('password.sms'), ['phone' => '01712345678'])->assertSessionHasErrors('phone');

        $wrong = $codes[0] === '000000' ? '111111' : '000000';
        for ($try = 0; $try < 5; $try++) {
            $this->travel(13)->seconds();
            $change($wrong)->assertSessionHasErrors('code');
        }
        // Five wrong tries use the code up.
        $change($codes[0])->assertSessionHasErrors('code');
        $this->assertTrue(Hash::check('the-old-password', $user->fresh()->password));

        $this->travel(2)->minutes();
        $this->post(route('password.sms'), ['phone' => '01712345678'])->assertSessionHasNoErrors();
        $this->travel(2)->minutes();
        $change($codes[1])->assertSessionHasNoErrors()->assertRedirect(route('login'))->assertSessionHas('status', 'password-reset');
        $this->assertTrue(Hash::check('123456', $user->fresh()->password));
        $change($codes[1])->assertRedirect(route('password.request'));
    }

    public function test_a_six_digit_password_and_a_mobile_number_are_enough_to_register(): void
    {
        $area = DB::table('upazilas')->where('name_en', 'Mirpur')->first();
        $form = [
            'name' => 'New Owner', 'email' => 'owner@example.test', 'phone' => '+880 1712-345678', 'password' => '123456', 'password_confirmation' => '123456',
            'district_id' => $area->district_id, 'upazila_id' => $area->id, 'address' => 'House 1',
            'name_bn' => 'দোকান', 'slug' => 'new-shop', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ];

        $this->post(route('register'), [...$form, 'phone' => '12345'])->assertSessionHasErrors('phone');
        $this->post(route('register'), [...$form, 'password' => '12345', 'password_confirmation' => '12345'])->assertSessionHasErrors('password');
        $this->post(route('register'), $form)->assertSessionHasNoErrors();
        $this->assertDatabaseHas('users', ['email' => 'owner@example.test', 'phone' => '01712345678']);

        auth()->guard('web')->logout();
        $this->flushSession()->post(route('register'), [...$form, 'email' => 'other@example.test', 'slug' => 'other-shop', 'phone' => '01712345678'])
            ->assertSessionHasErrors(['phone' => __('messaging.phone_taken')]);
    }

    public function test_the_mobile_number_is_changed_only_with_the_password(): void
    {
        User::factory()->create(['phone' => '01812345678']);
        $user = User::factory()->create(['password' => 'the-old-password']);
        $url = route('account.phone.update');

        $this->actingAs($user)->put($url, ['phone' => '01712345678', 'current_password' => 'wrong'])->assertSessionHasErrors('current_password');
        $this->put($url, ['phone' => '01812345678', 'current_password' => 'the-old-password'])->assertSessionHasErrors('phone');
        $this->put($url, ['phone' => '০১৭১২৩৪৫৬৭৮', 'current_password' => 'the-old-password'])->assertSessionHasNoErrors();

        $this->assertDatabaseHas('users', ['id' => $user->id, 'phone' => '01712345678']);
    }

    private function signInSuper(): void
    {
        $super = User::factory()->create(['platform_super_admin' => true, 'two_factor_secret' => (new Google2FA)->generateSecretKey()]);
        $otp = (new Google2FA)->getCurrentOtp($super->two_factor_secret);
        $this->flushSession()->actingAs($super)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $otp])
            ->assertSessionHasNoErrors()->assertRedirect();
        $this->actingAs($super->fresh());
    }
}
