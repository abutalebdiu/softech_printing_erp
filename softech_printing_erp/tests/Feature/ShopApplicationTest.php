<?php

namespace Tests\Feature;

use App\Models\User;
use App\StandardPlans;
use App\SubscriptionAccess;
use App\VoterSlips;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class ShopApplicationTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Notification::fake();
        StandardPlans::publish();
    }

    public function test_the_platform_sells_a_14_day_trial_and_a_299_taka_month_with_every_built_module(): void
    {
        $this->get(route('register', ['plan' => StandardPlans::PREMIUM]))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('Account', shouldExist: false)->has('offers', 2)
            ->where('offers.0.code', StandardPlans::TRIAL)->where('offers.0.kind', 'trial')->where('offers.0.trial_days', 14)->where('offers.0.full', true)
            ->where('offers.1.code', StandardPlans::PREMIUM)->where('offers.1.price', '299.00')->where('offers.1.term_days', 30)->where('offers.1.full', true)
            ->where('plan', StandardPlans::PREMIUM));
    }

    public function test_a_trial_shop_is_registered_in_one_step_and_its_days_start_at_approval(): void
    {
        $this->post(route('register'), $this->application())->assertSessionHasNoErrors()->assertRedirect(route('verification.notice'));

        $owner = User::query()->where('email', 'owner@example.test')->firstOrFail();
        $tenant = DB::table('tenants')->where('slug', 'new-studio')->firstOrFail();
        $this->assertSame('pending', $tenant->status);
        $this->assertDatabaseHas('memberships', ['tenant_id' => $tenant->id, 'user_id' => $owner->id]);
        $this->assertDatabaseHas('subscriptions', ['tenant_id' => $tenant->id, 'state' => 'pending']);
        $this->assertDatabaseCount('subscription_payments', 0);
        $this->assertNull(SubscriptionAccess::effective($tenant->id));

        // Waiting does not use up any of the trial.
        $this->travel(5)->days();
        $this->signInSuper();
        $this->get(route('admin.requests.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('PlatformRequests', shouldExist: false)->has('requests.data', 1)
            ->where('requests.data.0.slug', 'new-studio')->where('requests.data.0.owner.email', 'owner@example.test')
            ->where('requests.data.0.payment', null)->where('requests.data.0.voter', null)->has('requests.data.0.trial.plan_bn'));
        $this->post(route('admin.requests.approve', 'new-studio'), [])->assertSessionHasNoErrors()->assertRedirect(route('admin.requests.index'));

        $term = SubscriptionAccess::effective($tenant->id);
        $this->assertSame('trial', $term->state);
        $this->assertSame(14, SubscriptionAccess::daysLeft($term));
        $this->assertTrue(SubscriptionAccess::hasModule($term, 'M13'));
        $this->assertDatabaseHas('tenants', ['id' => $tenant->id, 'status' => 'active']);
        $this->get(route('admin.requests.index'))->assertInertia(fn (AssertableInertia $page) => $page->has('requests.data', 0));

        $this->travel(14)->days();
        $this->travel(1)->minutes();
        $this->assertNull(SubscriptionAccess::effective($tenant->id));
    }

    public function test_premium_is_paid_at_registration_and_approved_with_the_money_checked(): void
    {
        $this->post(route('register'), $this->application(['plan_code' => StandardPlans::PREMIUM, ...$this->payment('299.00', 'abc123')]))
            ->assertSessionHasNoErrors()->assertRedirect(route('verification.notice'));

        $tenant = DB::table('tenants')->where('slug', 'new-studio')->firstOrFail();
        $this->assertDatabaseHas('subscription_payments', ['tenant_id' => $tenant->id, 'amount' => '299.00', 'state' => 'pending', 'submitted_ref' => 'ABC123']);

        $this->signInSuper();
        // The money has to be checked, and the whole of it.
        $this->post(route('admin.requests.approve', 'new-studio'), [])->assertSessionHasErrors('verified');
        $this->post(route('admin.requests.approve', 'new-studio'), ['verified' => true, 'confirmed_amount' => '200'])
            ->assertSessionHasErrors('confirmed_amount');
        $this->assertDatabaseHas('tenants', ['id' => $tenant->id, 'status' => 'pending']);
        $this->assertDatabaseHas('subscription_payments', ['tenant_id' => $tenant->id, 'state' => 'pending']);

        $this->post(route('admin.requests.approve', 'new-studio'), ['verified' => true, 'confirmed_amount' => '২৯৯'])
            ->assertSessionHasNoErrors();

        $this->assertDatabaseHas('tenants', ['id' => $tenant->id, 'status' => 'active']);
        $this->assertDatabaseHas('subscription_payments', ['tenant_id' => $tenant->id, 'state' => 'paid']);
        $term = SubscriptionAccess::effective($tenant->id);
        $this->assertSame('active', $term->state);
        $this->assertSame(30, SubscriptionAccess::daysLeft($term));
    }

    public function test_a_price_that_does_not_match_leaves_no_account_and_no_shop(): void
    {
        $this->post(route('register'), $this->application(['plan_code' => StandardPlans::PREMIUM, ...$this->payment('200.00', 'abc123')]))
            ->assertSessionHasErrors('expected_amount');

        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('tenants', 0);
    }

    public function test_a_shop_needs_its_details_and_a_paid_package_needs_the_payment(): void
    {
        $this->post(route('register'), $this->application(['name_bn' => '', 'plan_code' => StandardPlans::PREMIUM]))
            ->assertSessionHasErrors(['name_bn', 'wallet', 'sender_number', 'transaction_ref', 'expected_amount']);
        $this->post(route('register'), $this->application(['plan_code' => 'no-such-plan']))->assertSessionHasErrors('plan_code');

        $this->assertDatabaseCount('users', 0);
    }

    public function test_registration_always_opens_a_shop_and_staff_do_not_sign_up_there(): void
    {
        $this->post(route('register'), $this->application(['name_bn' => '', 'slug' => '', 'purpose' => 'staff']))
            ->assertSessionHasErrors(['name_bn', 'slug']);

        $this->assertDatabaseCount('users', 0);
    }

    public function test_the_requests_page_is_for_the_platform_owner_alone(): void
    {
        $this->get(route('admin.requests.index'))->assertRedirect(route('login'));
        $this->actingAs($this->platformUser(['platform_shop_reviewer' => true, 'platform_billing_reviewer' => true]))
            ->get(route('admin.requests.index'))->assertForbidden();
        $this->actingAs($this->platformUser(['platform_super_admin' => true]))
            ->get(route('admin.requests.index'))->assertRedirect(route('admin.two-factor.show'));
    }

    public function test_turning_down_a_new_shop_turns_down_everything_that_came_with_it(): void
    {
        $this->post(route('register'), $this->application(['plan_code' => StandardPlans::PREMIUM, ...$this->payment('299.00', 'abc123')]))
            ->assertSessionHasNoErrors();
        $tenant = DB::table('tenants')->where('slug', 'new-studio')->firstOrFail();

        $this->signInSuper();
        $this->post(route('admin.requests.reject', 'new-studio'), ['part' => 'shop', 'reason' => 'No'])->assertSessionHasErrors('reason');
        $this->post(route('admin.requests.reject', 'new-studio'), ['part' => 'shop', 'reason' => 'The money never arrived'])->assertSessionHasNoErrors();

        $this->assertDatabaseHas('tenants', ['id' => $tenant->id, 'status' => 'archived']);
        $this->assertDatabaseHas('subscription_payments', ['tenant_id' => $tenant->id, 'state' => 'rejected']);
        $this->assertDatabaseMissing('subscriptions', ['tenant_id' => $tenant->id, 'state' => 'pending']);
    }

    public function test_registration_takes_no_voter_slip_request(): void
    {
        $this->post(route('register'), $this->application(['voter_slip' => true]))->assertSessionHasNoErrors();

        $this->assertDatabaseCount('voter_slip_requests', 0);
    }

    public function test_the_owner_pays_the_voter_slip_fee_from_the_dashboard_and_is_approved_after_a_call(): void
    {
        [$owner, $tenant, $branch] = $this->openShop();
        $url = route('subscription.voter-slip.store', 'new-studio');
        $paid = ['wallet' => 'nagad', 'sender_number' => '+880 1700-000000', 'expected_amount' => '199.00'];

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->get(route('dashboard'))
            ->assertInertia(fn (AssertableInertia $page) => $page->where('voterSlip.fee', '199.00')->where('voterSlip.latest', null)->where('voterSlip.runningUntil', null));
        $this->from(route('dashboard'))->post($url, [])->assertSessionHasErrors(['wallet', 'sender_number', 'expected_amount']);
        $this->from(route('dashboard'))->post($url, [...$paid, 'expected_amount' => '1.00'])->assertSessionHasErrors('voter_slip');
        $this->post($url, $paid)->assertSessionHasNoErrors()->assertRedirect(route('dashboard'));
        $this->from(route('dashboard'))->post($url, $paid)->assertSessionHasErrors('voter_slip');
        $this->assertDatabaseCount('voter_slip_requests', 1);
        $this->assertDatabaseHas('voter_slip_requests', ['tenant_id' => $tenant, 'amount' => '199.00', 'wallet' => 'nagad', 'sender_number' => '01700000000', 'state' => 'pending']);
        $this->assertFalse(VoterSlips::allows($tenant));

        // A two-step code cannot be used twice, so the second visit is made by a second owner account.
        $this->signInSuper();
        $this->get(route('admin.requests.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('requests.data.0.voter.sender', '01700000000')->where('requests.data.0.voter.amount', '199.00')->where('defaultDays', 30));
        // No letter and no typed amount: the days are all that is said.
        $this->post(route('admin.requests.approve', 'new-studio'), ['include_voter' => true])->assertSessionHasErrors('days');
        $this->post(route('admin.requests.approve', 'new-studio'), ['include_voter' => true, 'days' => 45])->assertSessionHasNoErrors();

        $this->assertTrue(VoterSlips::allows($tenant));
        $this->assertSame(45, VoterSlips::authorization($tenant)['retention_days']);
        $this->assertDatabaseHas('voter_slip_requests', ['tenant_id' => $tenant, 'state' => 'approved']);
        $this->flushSession()->actingAs($owner)->withSession(['workspace_branch' => $branch])->get(route('dashboard'))
            ->assertInertia(fn (AssertableInertia $page) => $page->where('voterSlip.runningUntil', now('Asia/Dhaka')->addDays(44)->format('Y-m-d')));
        $this->from(route('dashboard'))->post($url, $paid)->assertSessionHasErrors('voter_slip');
    }

    public function test_the_platform_sets_the_fee_and_can_turn_a_voter_slip_request_down(): void
    {
        [$owner, $tenant, $branch] = $this->openShop();

        $this->signInSuper();
        $this->put(route('admin.requests.fee'), ['fee' => ''])->assertSessionHasErrors('fee');
        $this->put(route('admin.requests.fee'), ['fee' => '০'])->assertSessionHasErrors('fee');
        $this->put(route('admin.requests.fee'), ['fee' => '২৫০'])->assertSessionHasNoErrors();

        $this->flushSession()->actingAs($owner)->withSession(['workspace_branch' => $branch])
            ->post(route('subscription.voter-slip.store', 'new-studio'), ['wallet' => 'bkash', 'sender_number' => '01700000000', 'expected_amount' => '250.00'])
            ->assertSessionHasNoErrors();

        $this->signInSuper();
        $this->post(route('admin.requests.reject', 'new-studio'), ['part' => 'voter', 'reason' => 'The money did not arrive'])->assertSessionHasNoErrors();

        $this->assertDatabaseHas('voter_slip_requests', ['tenant_id' => $tenant, 'amount' => '250.00', 'state' => 'rejected']);
        $this->flushSession()->actingAs($owner)->withSession(['workspace_branch' => $branch])->get(route('dashboard'))
            ->assertInertia(fn (AssertableInertia $page) => $page->where('voterSlip.latest.state', 'rejected')->where('voterSlip.latest.note', 'The money did not arrive'));
    }

    /**
     * A shop on the trial, registered and approved, whose owner has verified the email address.
     *
     * @return array{User, int, int}
     */
    private function openShop(): array
    {
        $this->post(route('register'), $this->application())->assertSessionHasNoErrors();
        $owner = User::query()->where('email', 'owner@example.test')->firstOrFail();
        $owner->forceFill(['email_verified_at' => now(), 'status' => 'active'])->save();
        $tenant = (int) DB::table('tenants')->where('slug', 'new-studio')->value('id');
        $this->signInSuper();
        $this->post(route('admin.requests.approve', 'new-studio'), [])->assertSessionHasNoErrors();
        $this->flushSession();

        return [$owner, $tenant, (int) DB::table('branches')->where('tenant_id', $tenant)->value('id')];
    }

    /**
     * @param  array<string, mixed>  $values
     * @return array<string, mixed>
     */
    private function application(array $values = []): array
    {
        return [
            'name' => 'New Owner', 'email' => 'owner@example.test', 'phone' => '01712345678',
            'password' => 'test-passphrase-1', 'password_confirmation' => 'test-passphrase-1',
            'district_id' => $this->district('Dhaka'), 'upazila_id' => $this->upazila('Mirpur'), 'address' => 'House 1, Road 2',
            'name_bn' => 'নতুন স্টুডিও', 'name_en' => 'New Studio', 'slug' => 'new-studio', 'business_type' => 'studio',
            'branch_name_bn' => 'প্রধান শাখা', 'plan_code' => StandardPlans::TRIAL,
            ...$values,
        ];
    }

    /** @return array<string, string> */
    private function payment(string $total, string $reference): array
    {
        return ['wallet' => 'bkash', 'sender_number' => '01700000000', 'transaction_ref' => $reference, 'expected_amount' => $total];
    }

    private function district(string $name): int
    {
        return (int) DB::table('districts')->where('name_en', $name)->value('id');
    }

    private function upazila(string $name): int
    {
        return (int) DB::table('upazilas')->where('name_en', $name)->value('id');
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
