<?php

namespace Tests\Feature;

use App\CatalogEntity;
use App\Models\User;
use App\TenantRoles;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\URL;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

/** Screens that left people with nothing to do now say why, and give the next step. */
class StuckScreensTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_the_only_branch_is_chosen_without_asking(): void
    {
        [$owner, $tenant, $branch] = $this->shop('one-branch');
        $this->flushSession();

        $this->actingAs($owner)->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('selectedBranch', $branch));
        $this->assertSame($branch, session('workspace_branch'));

        DB::table('branches')->insert([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->flushSession();
        $this->actingAs($owner)->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('selectedBranch', null));
    }

    public function test_a_shop_that_is_closed_to_the_person_is_named_with_the_reason(): void
    {
        $owner = User::factory()->create();
        $this->register($owner, 'waiting-shop');
        $registration = route('shops.registration.show', 'waiting-shop');

        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->has('branches', 0)->has('blockedShops', 1)
            ->where('blockedShops.0.status', 'pending')->where('blockedShops.0.url', $registration));
        $this->get($registration)->assertOk();

        DB::table('tenants')->where('slug', 'waiting-shop')->update(['status' => 'suspended']);
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('blockedShops.0.status', 'suspended')->where('blockedShops.0.url', null));

        [, $tenant, $branch] = $this->shop('staffed-shop');
        $staff = $this->member($tenant, $branch, 'cashier');
        $this->actingAs($staff)->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->has('blockedShops', 0));
        DB::table('memberships')->where('user_id', $staff->id)->update(['status' => 'suspended']);
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->has('branches', 0)
            ->where('blockedShops.0.status', 'access_stopped')->where('blockedShops.0.url', null));
    }

    public function test_an_account_with_no_shop_is_offered_to_register_one(): void
    {
        $this->actingAs(User::factory()->create())->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('branches', 0)->has('blockedShops', 0)->has('invitations', 0)->where('shopMenu.urls.newShop', route('shops.register')));
    }

    public function test_an_owner_with_nothing_to_sell_is_sent_to_add_a_service(): void
    {
        [$owner, $tenant, $branch] = $this->shop('empty-catalog');
        $cashier = $this->member($tenant, $branch, 'cashier');
        $category = CatalogEntity::Category->url('create', 'empty-catalog').'?first=1';
        $service = CatalogEntity::Service->url('create', 'empty-catalog');
        $screens = ['dashboard', 'jobs.create', 'invoices.counter'];
        $firstService = function (User $user, ?string $expected) use ($screens): void {
            foreach ($screens as $screen) {
                $this->actingAs($user)->get(route($screen))->assertOk()
                    ->assertInertia(fn (AssertableInertia $page) => $page->where('firstServiceUrl', $expected));
            }
        };

        // A service needs a category first.
        $firstService($owner, $category);
        $categoryId = DB::table('service_categories')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'PRINT', 'name_bn' => 'প্রিন্ট', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $firstService($owner, $service);
        // Staff cannot add one, so they are not sent anywhere.
        $this->actingAs($cashier)->get(route('invoices.counter'))->assertInertia(fn (AssertableInertia $page) => $page->where('firstServiceUrl', null));

        DB::table('services')->insert([
            'tenant_id' => $tenant, 'category_id' => $categoryId, 'code' => 'COPY', 'name_bn' => 'প্রিন্ট কপি', 'unit' => 'hour',
            'base_price' => '45.67', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $firstService($owner, null);
    }

    public function test_a_wrongly_typed_address_can_be_put_right_before_it_is_verified(): void
    {
        Notification::fake();
        $this->withoutMiddleware(ThrottleRequests::class);
        User::factory()->create(['email' => 'taken@example.test']);
        $user = User::factory()->unverified()->create(['email' => 'typo@example.test', 'password' => Hash::make('test-passphrase-1')]);
        $oldLink = URL::temporarySignedRoute('verification.verify', now()->addMinutes(60), ['id' => $user->id, 'hash' => sha1('typo@example.test')]);
        $change = route('verification.email');

        $this->put($change, ['email' => 'right@example.test', 'password' => 'test-passphrase-1'])->assertRedirect(route('login'));
        $this->actingAs($user)->get(route('verification.notice'))->assertInertia(fn (AssertableInertia $page) => $page->component('Account')
            ->where('mode', 'verify')->where('verifyEmail', 'typo@example.test')->where('changeEmailUrl', $change));
        $this->put($change, ['email' => 'right@example.test', 'password' => 'someone-else'])->assertSessionHasErrors('password');
        $this->put($change, ['email' => 'TAKEN@example.test', 'password' => 'test-passphrase-1'])->assertSessionHasErrors('email');
        $this->put($change, ['email' => 'not an address', 'password' => 'test-passphrase-1'])->assertSessionHasErrors('email');
        $this->assertSame('typo@example.test', $user->fresh()->email);
        Notification::assertNothingSent();

        $this->put($change, ['email' => 'Right@Example.test', 'password' => 'test-passphrase-1'])
            ->assertSessionHasNoErrors()->assertRedirect(route('verification.notice'))->assertSessionHas('status', 'verification-sent');
        $this->assertSame('right@example.test', $user->fresh()->email);
        Notification::assertSentTo($user, VerifyEmail::class);
        // The link that went to the wrong address no longer verifies anything.
        $this->get($oldLink)->assertForbidden();
        $this->assertFalse($user->fresh()->hasVerifiedEmail());

        $user->markEmailAsVerified();
        $this->put($change, ['email' => 'third@example.test', 'password' => 'test-passphrase-1'])->assertRedirect(route('dashboard'));
        $this->assertSame('right@example.test', $user->fresh()->email);
    }

    public function test_the_verification_mail_is_in_bangla_for_a_bangla_account(): void
    {
        $user = User::factory()->unverified()->create(['locale' => 'bn']);
        $this->app->setLocale($user->preferredLocale());
        $mail = (new VerifyEmail)->toMail($user);

        $this->assertSame('আপনার ইমেইল যাচাই করুন', $mail->subject);
        $body = (string) $mail->render();
        foreach (['Verify your email', 'Verify Email', 'Please click', 'did not create', 'Regards', 'trouble clicking', 'All rights reserved'] as $english) {
            $this->assertStringNotContainsStringIgnoringCase($english, $body);
        }
    }

    private function register(User $owner, string $slug): void
    {
        $this->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertSessionHasNoErrors()->assertRedirect();
    }

    /** @return array{User, int, int} */
    private function shop(string $slug): array
    {
        $owner = User::factory()->create();
        $this->register($owner, $slug);
        $tenant = DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = DB::table('branches')->where('tenant_id', $tenant)->value('id');
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00', 'term_days' => 30,
            'branch_limit' => 2, 'staff_limit' => 5, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(3),
            'terms_snapshot' => json_encode(['modules' => ['M02', 'M12', 'M13']]), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $branch]);

        return [$owner, $tenant, $branch];
    }

    private function member(int $tenant, int $branch, string $role): User
    {
        $user = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $user->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);

        return $user;
    }
}
