<?php

namespace Tests\Feature;

use App\Coupons;
use App\Models\User;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class CouponTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_only_a_plan_manager_after_the_second_factor_can_open_the_coupon_pages(): void
    {
        $reviewer = User::factory()->create(['platform_billing_reviewer' => true, 'platform_shop_reviewer' => true]);
        $this->actingAs($reviewer)->get(route('admin.coupons.index'))->assertForbidden();
        $this->post(route('admin.coupons.store'), $this->coupon())->assertForbidden();
        $this->assertDatabaseCount('coupons', 0);

        [$manager, $code] = $this->account(['platform_plan_manager' => true]);
        $this->actingAs($manager)->get(route('admin.coupons.index'))->assertRedirect(route('admin.two-factor.show'));
        $this->post(route('admin.coupons.store'), $this->coupon())->assertRedirect(route('admin.two-factor.show'));
        $this->assertDatabaseCount('coupons', 0);

        $this->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])->assertRedirect();
        $this->actingAs($manager->fresh());
        $this->get(route('admin.coupons.index'))->assertOk()->assertInertia(fn (AssertableInertia $page) => $page->component('PlatformCoupons', shouldExist: false)->where('coupons.data', []));
        $this->get(route('admin.coupons.create'))->assertOk();
        $this->get(route('admin.coupons.edit', 999))->assertNotFound();
    }

    public function test_a_coupon_is_saved_with_its_days_in_bangladesh_time_and_every_rule_is_checked(): void
    {
        $this->signedInManager();
        $store = route('admin.coupons.store');
        $today = Coupons::today();

        $this->post($store, [...$this->coupon(), 'code' => ' eid-2026 ', 'value' => '১০', 'starts_on' => $today, 'ends_on' => now('Asia/Dhaka')->addDays(9)->format('Y-m-d'), 'max_uses' => '৫'])
            ->assertSessionHasNoErrors();
        $coupon = DB::table('coupons')->firstOrFail();
        $this->assertSame(['platform', null, 'EID-2026', 'percent', '10.00', 5, 1], [
            $coupon->scope_key, $coupon->tenant_id, $coupon->code, $coupon->discount_type, $coupon->value, $coupon->max_uses, $coupon->active,
        ]);
        $this->assertSame($today.' 00:00:00', Carbon::parse($coupon->starts_at, 'UTC')->setTimezone('Asia/Dhaka')->format('Y-m-d H:i:s'));
        $this->assertSame(now('Asia/Dhaka')->addDays(9)->format('Y-m-d').' 23:59:59', Carbon::parse($coupon->ends_at, 'UTC')->setTimezone('Asia/Dhaka')->format('Y-m-d H:i:s'));
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'coupon.created')->where('subject_ref', (string) $coupon->id)->count());
        $this->get(route('admin.coupons.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('coupons.data.0.code', 'EID-2026')->where('coupons.data.0.state', 'on')->where('coupons.data.0.paid', 0)->where('coupons.data.0.starts_on', $today));

        $this->post($store, [...$this->coupon(), 'code' => 'Eid-2026'])->assertSessionHasErrors('code');
        $bad = [
            ['code' => 'a b'], ['code' => 'ab'], ['code' => '-ABC'], ['code' => str_repeat('A', 41)], ['discount_type' => 'free'], ['value' => '0'], ['value' => '91'], ['value' => '10.505'], ['value' => 'ten'],
            ['discount_type' => 'fixed', 'value' => '0.00'], ['starts_on' => 'tomorrow'], ['ends_on' => now('Asia/Dhaka')->subDay()->format('Y-m-d')], ['ends_on' => ''],
            ['starts_on' => now('Asia/Dhaka')->addDays(5)->format('Y-m-d'), 'ends_on' => now('Asia/Dhaka')->addDays(2)->format('Y-m-d')],
            ['max_uses' => '0'], ['max_uses' => 'many'], ['max_uses' => '1000001'], ['active' => 'maybe'],
        ];
        foreach ($bad as $change) {
            $this->post($store, [...$this->coupon(), 'code' => 'OTHER', ...$change])->assertSessionHasErrors();
        }
        $this->assertDatabaseCount('coupons', 1);
        $this->post($store, [...$this->coupon(), 'code' => 'NINETY', 'value' => '90'])->assertSessionHasNoErrors();
        $this->post($store, [...$this->coupon(), 'code' => 'FLAT50', 'discount_type' => 'fixed', 'value' => '50.5', 'max_uses' => ''])->assertSessionHasNoErrors();
        $this->assertSame(['50.50', null], [DB::table('coupons')->where('code', 'FLAT50')->value('value'), DB::table('coupons')->where('code', 'FLAT50')->value('max_uses')]);
    }

    public function test_only_the_end_the_limit_and_the_switch_can_change_and_a_limit_never_drops_below_the_uses(): void
    {
        [$owner, $tenant, $branch] = $this->shop('limit-shop');
        $this->plan();
        $this->signedInManager();
        $this->post(route('admin.coupons.store'), $this->coupon())->assertSessionHasNoErrors();
        $coupon = DB::table('coupons')->firstOrFail();
        $update = route('admin.coupons.update', $coupon->id);
        $end = now('Asia/Dhaka')->addDays(40)->format('Y-m-d');

        $this->put($update, ['code' => 'CHANGED', 'discount_type' => 'fixed', 'value' => '99', 'starts_on' => '2020-01-01', 'tenant_id' => 9, 'ends_on' => $end, 'max_uses' => '3', 'active' => false])
            ->assertRedirect(route('admin.coupons.edit', $coupon->id))->assertSessionHasNoErrors();
        $changed = DB::table('coupons')->find($coupon->id);
        $this->assertSame([$coupon->code, $coupon->discount_type, $coupon->value, $coupon->starts_at, null], [$changed->code, $changed->discount_type, $changed->value, $changed->starts_at, $changed->tenant_id]);
        $this->assertSame([3, 0, $end.' 23:59:59'], [$changed->max_uses, $changed->active, Carbon::parse($changed->ends_at, 'UTC')->setTimezone('Asia/Dhaka')->format('Y-m-d H:i:s')]);
        $logged = array_keys(json_decode(DB::table('audit_logs')->where('event_code', 'coupon.updated')->value('changes'), true));
        sort($logged);
        $this->assertSame(['active', 'code', 'ends_at', 'max_uses'], $logged);

        $this->put($update, ['ends_on' => $end, 'max_uses' => '3', 'active' => false])->assertRedirect();
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'coupon.updated')->count());
        $this->put($update, ['ends_on' => '2000-01-01', 'max_uses' => '3', 'active' => true])->assertSessionHasErrors('ends_on');
        $this->put($update, ['ends_on' => $end, 'max_uses' => '3', 'active' => true])->assertSessionHasNoErrors();

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])
            ->post(route('subscription.billing.submit', 'limit-shop'), $this->payment(['expected_amount' => '225.45', 'coupon_code' => 'SAVE10']))->assertSessionHasNoErrors();
        $this->assertSame(1, DB::table('subscription_payments')->where('tenant_id', $tenant)->whereNotNull('coupon_id')->count());
        $this->heldBy($tenant, $coupon->id, 'pending');

        $this->signedInManager();
        $this->put($update, ['ends_on' => $end, 'max_uses' => '', 'active' => true])->assertSessionHasNoErrors();
        $this->assertNull(DB::table('coupons')->find($coupon->id)->max_uses);
        $this->put($update, ['ends_on' => $end, 'max_uses' => '1', 'active' => true])->assertSessionHasErrors(['max_uses' => __('coupons.max_below_uses', ['count' => 2])]);
        $this->put($update, ['ends_on' => $end, 'max_uses' => '2', 'active' => true])->assertSessionHasNoErrors();
        $this->assertSame(2, DB::table('coupons')->find($coupon->id)->max_uses);
        $this->get(route('admin.coupons.edit', $coupon->id))->assertInertia(fn (AssertableInertia $page) => $page->where('coupon.pending', 2)->where('coupon.paid', 0)->where('coupon.type', 'percent'));
        $this->get(route('admin.coupons.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('coupons.data.0.state', 'used_up')->where('coupons.data.0.pending', 2));
    }

    public function test_a_shop_sees_what_a_code_takes_off_before_it_sends_the_payment(): void
    {
        [$owner, , $branch] = $this->shop('preview-shop');
        $this->plan();
        $this->plan('premium', price: '1000.00');
        $this->coupon10();
        $url = route('subscription.billing.show', 'preview-shop');

        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page->where('coupon', null));
        $this->get($url.'?coupon=%20save10%20')->assertInertia(fn (AssertableInertia $page) => $page
            ->where('coupon.code', 'SAVE10')->where('coupon.error', null)
            ->where('coupon.quotes.starter', ['discount' => '25.05', 'payable' => '225.45'])
            ->where('coupon.quotes.premium', ['discount' => '100.00', 'payable' => '900.00']));

        $this->coupon10(['code' => 'FLAT250', 'discount_type' => 'fixed', 'value' => '250.50']);
        $this->get($url.'?coupon=FLAT250')->assertInertia(fn (AssertableInertia $page) => $page
            ->where('coupon.error', null)->where('coupon.quotes.starter', null)->where('coupon.quotes.premium', ['discount' => '250.50', 'payable' => '749.50']));

        $cases = [
            'NOPE' => 'not_valid', 'OFF' => 'not_valid', 'SOON' => 'not_started', 'OLD' => 'expired', 'FULL' => 'used_up',
        ];
        $this->coupon10(['code' => 'OFF', 'active' => false]);
        $this->coupon10(['code' => 'SOON', 'starts_at' => now()->addDay()->toDateTimeString(), 'ends_at' => now()->addDays(5)->toDateTimeString()]);
        $this->coupon10(['code' => 'OLD', 'starts_at' => now()->subDays(5)->toDateTimeString(), 'ends_at' => now()->subSecond()->toDateTimeString()]);
        $full = $this->coupon10(['code' => 'FULL', 'max_uses' => 1]);
        [, $other] = $this->shop('other-shop');
        $this->heldBy($other, $full, 'pending');
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        foreach ($cases as $code => $reason) {
            $this->get($url.'?coupon='.$code)->assertInertia(fn (AssertableInertia $page) => $page
                ->where('coupon.error', __('coupons.'.$reason))->where('coupon.quotes', []));
        }
        $this->assertSame(0, DB::table('subscription_payments')->where('tenant_id', DB::table('tenants')->where('slug', 'preview-shop')->value('id'))->count());
    }

    public function test_a_code_can_only_be_tried_a_few_times_a_minute(): void
    {
        $this->shop('tries-shop');
        $this->plan();
        $url = route('subscription.billing.show', 'tries-shop');
        for ($try = 1; $try <= 20; $try++) {
            $this->get($url.'?coupon=GUESS'.$try)->assertInertia(fn (AssertableInertia $page) => $page->where('coupon.error', __('coupons.not_valid')));
        }
        $this->coupon10();
        $this->get($url.'?coupon=SAVE10')->assertInertia(fn (AssertableInertia $page) => $page->where('coupon.error', __('coupons.too_many'))->where('coupon.quotes', []));
        $this->travel(61)->seconds();
        $this->get($url.'?coupon=SAVE10')->assertInertia(fn (AssertableInertia $page) => $page->where('coupon.error', null)->where('coupon.quotes.starter.payable', '225.45'));
    }

    public function test_a_discounted_payment_keeps_its_discount_and_is_approved_for_the_amount_that_was_paid(): void
    {
        [, $tenant] = $this->shop('coupon-shop');
        $this->plan();
        $id = $this->coupon10();
        $url = route('subscription.billing.show', 'coupon-shop');

        $this->post($url, $this->payment(['expected_amount' => '250.50', 'coupon_code' => 'save10']))->assertSessionHasErrors('plan_code');
        $this->post($url, $this->payment(['expected_amount' => '225.45', 'coupon_code' => 'NOPE']))->assertSessionHasErrors('coupon_code');
        $this->post($url, $this->payment(['expected_amount' => '225.45', 'coupon_code' => '']))->assertSessionHasErrors('plan_code');
        $this->assertDatabaseCount('subscription_payments', 0);
        $this->assertDatabaseCount('subscriptions', 0);

        $data = $this->payment(['expected_amount' => '225.45', 'coupon_code' => ' save10 ']);
        $this->post($url, $data)->assertRedirect($url)->assertSessionHasNoErrors();
        $payment = DB::table('subscription_payments')->firstOrFail();
        $this->assertSame(['225.45', '25.05', $id, 'pending'], [$payment->amount, $payment->discount_amount, $payment->coupon_id, $payment->state]);
        $this->assertSame('250.50', json_decode(DB::table('subscriptions')->value('terms_snapshot'), true)['price']);
        $submitted = json_decode(DB::table('audit_logs')->where('event_code', 'subscription.payment_submitted')->value('changes'), true);
        $this->assertSame([$id, '25.05', '225.45'], [$submitted['coupon_id'], $submitted['discount'], $submitted['amount']]);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page->where('pending', true)->where('coupon', null)
            ->where('history.data.0.amount', '225.45')->where('history.data.0.coupon', ['code' => 'SAVE10', 'discount' => '25.05', 'list' => '250.50']));

        $this->post($url, $data)->assertRedirect($url)->assertSessionHasNoErrors();
        $this->post($url, [...$data, 'coupon_code' => null])->assertSessionHasErrors('reference');
        $this->post($url, [...$data, 'coupon_code' => 'OTHER'])->assertSessionHasErrors('reference');
        $this->assertDatabaseCount('subscription_payments', 1);

        $reviewer = $this->reviewer();
        $this->confirm($reviewer);
        $this->get(route('admin.billing.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('payments.data.0.amount', '225.45')->where('payments.data.0.coupon', ['code' => 'SAVE10', 'discount' => '25.05', 'list' => '250.50']));
        $approve = route('admin.billing.approve', $payment->id);
        $this->from(route('admin.billing.index'))->post($approve, ['confirmed_amount' => '250.50', 'verified' => true])->assertSessionHasErrors('confirmed_amount');
        $this->assertDatabaseCount('usage_logs', 0);
        $this->post($approve, ['confirmed_amount' => '২২৫.৪৫', 'verified' => true])->assertSessionHasNoErrors();
        $this->post($approve, ['confirmed_amount' => '225.45', 'verified' => true])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('subscription_payments', ['id' => $payment->id, 'state' => 'paid', 'amount' => '225.45', 'discount_amount' => '25.05']);
        $this->assertDatabaseHas('subscriptions', ['id' => $payment->subscription_id, 'state' => 'active']);
        $this->assertDatabaseCount('usage_logs', 1);
        $log = DB::table('usage_logs')->firstOrFail();
        $this->assertSame([$tenant, $payment->subscription_id, 'M01', 'coupon_redeemed', 'coupon:'.$id.':payment:'.$payment->id], [
            $log->tenant_id, $log->subscription_id, $log->module_code, $log->metric, $log->event_key,
        ]);
        $this->assertSame(1.0, (float) $log->units);
        $approved = json_decode(DB::table('audit_logs')->where('event_code', 'subscription.payment_approved')->value('changes'), true);
        $this->assertSame([$id, '25.05'], [$approved['coupon_id'], $approved['discount']]);
    }

    public function test_a_payment_without_a_coupon_and_a_rejected_coupon_payment_leave_no_redemption(): void
    {
        [$owner, , $branch] = $this->shop('plain-shop');
        $this->plan();
        $this->coupon10();
        $url = route('subscription.billing.show', 'plain-shop');
        $this->post($url, $this->payment())->assertSessionHasNoErrors();
        $plain = DB::table('subscription_payments')->firstOrFail();
        $this->assertSame([null, '0.00'], [$plain->coupon_id, $plain->discount_amount]);
        $this->confirm($this->reviewer());
        $this->post(route('admin.billing.approve', $plain->id), ['confirmed_amount' => '250.50', 'verified' => true])->assertSessionHasNoErrors();
        $this->assertDatabaseCount('usage_logs', 0);

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->post($url, $this->payment(['reference' => 'DEMO/002', 'expected_amount' => '225.45', 'coupon_code' => 'SAVE10']))->assertSessionHasNoErrors();
        $discounted = DB::table('subscription_payments')->where('submitted_ref', 'DEMO/002')->firstOrFail();
        $this->confirm($this->reviewer());
        $this->post(route('admin.billing.reject', $discounted->id))->assertRedirect(route('admin.billing.index'));
        $this->assertDatabaseCount('usage_logs', 0);
        $this->assertDatabaseHas('subscription_payments', ['id' => $discounted->id, 'state' => 'rejected', 'coupon_id' => $discounted->coupon_id]);

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->post($url, $this->payment(['reference' => 'DEMO/003', 'expected_amount' => '225.45', 'coupon_code' => 'SAVE10']))->assertSessionHasNoErrors();
        $this->assertSame(1, DB::table('subscription_payments')->where('state', 'pending')->count());
    }

    public function test_a_limited_coupon_is_held_by_waiting_payments_and_given_back_when_one_is_rejected(): void
    {
        [$first, , $firstBranch] = $this->shop('first-shop');
        $this->plan();
        $id = $this->coupon10(['max_uses' => 1]);
        $this->post(route('subscription.billing.show', 'first-shop'), $this->payment(['expected_amount' => '225.45', 'coupon_code' => 'SAVE10']))->assertSessionHasNoErrors();
        $held = DB::table('subscription_payments')->where('coupon_id', $id)->firstOrFail();

        [$second, , $secondBranch] = $this->shop('second-shop');
        $secondUrl = route('subscription.billing.show', 'second-shop');
        $this->post($secondUrl, $this->payment(['reference' => 'SECOND/1', 'expected_amount' => '225.45', 'coupon_code' => 'SAVE10']))->assertSessionHasErrors(['coupon_code' => __('coupons.used_up')]);
        $this->assertSame(0, DB::table('subscription_payments')->where('tenant_id', DB::table('tenants')->where('slug', 'second-shop')->value('id'))->count());

        $this->confirm($this->reviewer());
        $this->post(route('admin.billing.reject', $held->id))->assertRedirect();
        $this->actingAs($second)->withSession(['workspace_branch' => $secondBranch]);
        $this->post($secondUrl, $this->payment(['reference' => 'SECOND/2', 'expected_amount' => '225.45', 'coupon_code' => 'SAVE10']))->assertSessionHasNoErrors();
        $this->assertSame(1, DB::table('subscription_payments')->where('coupon_id', $id)->where('state', 'pending')->count());
        $this->actingAs($first)->withSession(['workspace_branch' => $firstBranch]);
        $this->post(route('subscription.billing.show', 'first-shop'), $this->payment(['reference' => 'FIRST/2', 'expected_amount' => '225.45', 'coupon_code' => 'SAVE10']))->assertSessionHasErrors('coupon_code');
    }

    public function test_a_shop_uses_a_coupon_once_even_after_it_is_approved(): void
    {
        [$owner, , $branch] = $this->shop('once-shop');
        $this->plan();
        $this->coupon10();
        $url = route('subscription.billing.show', 'once-shop');
        $this->post($url, $this->payment(['expected_amount' => '225.45', 'coupon_code' => 'SAVE10']))->assertSessionHasNoErrors();
        $this->confirm($this->reviewer());
        $this->post(route('admin.billing.approve', DB::table('subscription_payments')->value('id')), ['confirmed_amount' => '225.45', 'verified' => true])->assertSessionHasNoErrors();

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->get($url.'?coupon=SAVE10')->assertInertia(fn (AssertableInertia $page) => $page->where('coupon.error', __('coupons.already_used')));
        $this->post($url, $this->payment(['reference' => 'AGAIN/1', 'expected_amount' => '225.45', 'coupon_code' => 'SAVE10']))->assertSessionHasErrors(['coupon_code' => __('coupons.already_used')]);
        $this->assertDatabaseCount('subscription_payments', 1);
        $this->post($url, $this->payment(['reference' => 'AGAIN/2']))->assertSessionHasNoErrors();
        $this->assertSame([null, '0.00'], [DB::table('subscription_payments')->where('submitted_ref', 'AGAIN/2')->value('coupon_id'), DB::table('subscription_payments')->where('submitted_ref', 'AGAIN/2')->value('discount_amount')]);
    }

    public function test_the_discount_is_rounded_down_and_never_leaves_nothing_to_pay(): void
    {
        $coupon = fn (string $type, string $value): object => (object) ['discount_type' => $type, 'value' => $value];
        $this->assertSame(['discount' => '25.05', 'payable' => '225.45'], Coupons::apply($coupon('percent', '10.00'), '250.50'));
        $this->assertSame(['discount' => '83.49', 'payable' => '167.01'], Coupons::apply($coupon('percent', '33.33'), '250.50'));
        $this->assertSame(['discount' => '225.45', 'payable' => '25.05'], Coupons::apply($coupon('percent', '90.00'), '250.50'));
        $this->assertSame(['discount' => '50.00', 'payable' => '200.50'], Coupons::apply($coupon('fixed', '50.00'), '250.50'));
        $this->assertSame(['discount' => '250.49', 'payable' => '0.01'], Coupons::apply($coupon('fixed', '250.49'), '250.50'));
        $this->assertNull(Coupons::apply($coupon('fixed', '250.50'), '250.50'));
        $this->assertNull(Coupons::apply($coupon('fixed', '999.00'), '250.50'));
        $this->assertNull(Coupons::apply($coupon('percent', '10.00'), '0.05'));
        $this->assertSame(['discount' => '9000000000000000.00', 'payable' => '1000000000000000.00'], Coupons::apply($coupon('percent', '90.00'), '10000000000000000.00'));
    }

    public function test_the_coupon_pages_do_not_ask_the_database_more_per_row(): void
    {
        [, $tenant] = $this->shop('rows-shop');
        $this->plan();
        $this->signedInManager();
        $this->post(route('admin.coupons.store'), $this->coupon())->assertSessionHasNoErrors();
        $this->get(route('admin.coupons.index'))->assertOk();
        $few = $this->queriesFor(fn () => $this->get(route('admin.coupons.index'))->assertOk());
        foreach (range(1, 14) as $number) {
            $this->heldBy($tenant, $this->coupon10(['code' => 'EXTRA'.$number]), $number % 2 === 0 ? 'paid' : 'pending');
        }
        $many = $this->queriesFor(fn () => $this->get(route('admin.coupons.index'))->assertOk()->assertInertia(fn (AssertableInertia $page) => $page->has('coupons.data', 15)->where('coupons.data.0.paid', 1)));
        $this->assertSame($few, $many);
    }

    private function queriesFor(callable $request): int
    {
        $count = 0;
        DB::listen(function (QueryExecuted $query) use (&$count): void {
            $count++;
        });
        $request();

        return $count;
    }

    private function signedInManager(): User
    {
        [$manager, $code] = $this->account(['platform_plan_manager' => true]);
        $this->actingAs($manager)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])->assertRedirect();
        $manager = $manager->fresh();
        $this->actingAs($manager);

        return $manager;
    }

    private function reviewer(): User
    {
        return User::factory()->create(['platform_billing_reviewer' => true, 'two_factor_secret' => (new Google2FA)->generateSecretKey()]);
    }

    private function confirm(User $user): void
    {
        $otp = (new Google2FA)->getCurrentOtp($user->two_factor_secret);
        $this->actingAs($user)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $otp])->assertRedirect();
        $this->actingAs($user->fresh());
    }

    /** @return array{0: User, 1: string} */
    private function account(array $attributes): array
    {
        $authenticator = new Google2FA;
        $secret = $authenticator->generateSecretKey();

        return [User::factory()->create([...$attributes, 'two_factor_secret' => $secret]), $authenticator->getCurrentOtp($secret)];
    }

    /** @return array{0: User, 1: int, 2: int} */
    private function shop(string $slug): array
    {
        $owner = User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertRedirect();
        $tenant = DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = DB::table('branches')->where('tenant_id', $tenant)->value('id');
        $this->withSession(['workspace_branch' => $branch]);

        return [$owner, $tenant, $branch];
    }

    private function plan(string $code = 'starter', string $price = '250.50'): int
    {
        $id = DB::table('plans')->insertGetId([
            'code' => $code, 'name_bn' => 'পরীক্ষার প্ল্যান', 'name_en' => 'Test plan', 'price' => $price, 'term_days' => 30,
            'trial_days' => 14, 'branch_limit' => 2, 'staff_limit' => 4, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('plan_modules')->insert(['plan_id' => $id, 'module_code' => 'M02', 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    /** @return array<string, mixed> the form of a new coupon */
    private function coupon(): array
    {
        return [
            'code' => 'SAVE10', 'discount_type' => 'percent', 'value' => '10', 'starts_on' => Coupons::today(),
            'ends_on' => now('Asia/Dhaka')->addDays(30)->format('Y-m-d'), 'max_uses' => '', 'active' => true,
        ];
    }

    /** A stored coupon: 10 percent off, valid now. */
    private function coupon10(array $values = []): int
    {
        return DB::table('coupons')->insertGetId([
            'tenant_id' => null, 'scope_key' => 'platform', 'code' => 'SAVE10', 'discount_type' => 'percent', 'value' => '10.00', 'max_uses' => null,
            'starts_at' => now()->subDay()->toDateTimeString(), 'ends_at' => now()->addDays(30)->toDateTimeString(), 'active' => true,
            'created_at' => now(), 'updated_at' => now(), ...$values,
        ]);
    }

    /** A payment of another shop that holds a coupon, in the given state. */
    private function heldBy(int $tenant, int $coupon, string $state): void
    {
        $subscription = DB::table('subscriptions')->insertGetId([
            'tenant_id' => $tenant, 'plan_id' => DB::table('plans')->value('id') ?? $this->plan('held-'.Str::random(5)), 'state' => $state === 'paid' ? 'active' : 'pending',
            'starts_at' => now(), 'ends_at' => now()->addDays(30), 'terms_snapshot' => '{}', 'auto_renew' => false, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscription_payments')->insert([
            'tenant_id' => $tenant, 'subscription_id' => $subscription, 'submitted_by' => DB::table('users')->value('id'), 'provider' => 'manual', 'submitted_ref' => 'HELD/'.Str::random(8),
            'amount' => '225.45', 'currency' => 'BDT', 'idempotency_key' => Str::uuid()->toString(), 'state' => $state, 'coupon_id' => $coupon, 'discount_amount' => '25.05',
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    /** @return array<string, string> */
    private function payment(array $values = []): array
    {
        return ['plan_code' => 'starter', 'wallet' => 'bkash', 'sender_number' => '01700000000', 'reference' => 'demo/001', 'expected_amount' => '250.50', 'idempotency_key' => Str::uuid()->toString(), ...$values];
    }
}
