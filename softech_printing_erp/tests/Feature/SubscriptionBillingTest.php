<?php

namespace Tests\Feature;

use App\Models\User;
use App\SitePages;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use RuntimeException;
use Tests\TestCase;

class SubscriptionBillingTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_payment_is_idempotent_and_entitlement_starts_only_after_verified_approval(): void
    {
        $this->withoutVite();
        [$owner, $tenant, $branch] = $this->shop('paid-shop');
        $this->plan();
        $url = route('subscription.billing.show', 'paid-shop');
        $data = $this->requestData();
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->component('ShopBilling', shouldExist: false)->where('pending', false)->where('plans.data.0.price', '250.50'));
        $this->post($url, [...$data, 'amount' => '1.00', 'tenant_id' => 999])->assertRedirect($url);
        $this->post($url, $data)->assertRedirect($url);
        $this->post($url, [...$data, 'idempotency_key' => Str::uuid()->toString()])->assertRedirect($url);
        $payment = DB::table('subscription_payments')->firstOrFail();
        $this->assertDatabaseHas('subscription_payments', [
            'id' => $payment->id, 'tenant_id' => $tenant, 'state' => 'pending', 'external_ref' => null, 'amount' => '250.50',
        ]);
        $this->assertDatabaseCount('subscriptions', 1);
        $this->getJson(route('workspace.modules'))->assertExactJson(['modules' => []]);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->where('pending', true)->where('history.data.0.state', 'pending')->where('history.data.0.starts_at', null));

        $reviewer = $this->reviewer();
        $approve = route('admin.billing.approve', $payment->id);
        $this->actingAs($reviewer)->post($approve, $this->confirmation())->assertRedirect(route('admin.two-factor.show'));
        $this->confirmReviewer($reviewer);
        $this->from(route('admin.billing.index'))->post($approve, $this->confirmation('1.00'))->assertSessionHasErrors('confirmed_amount');
        $this->post($approve, ['confirmed_amount' => '250.50'])->assertSessionHasErrors('verified');
        $this->assertDatabaseHas('subscriptions', ['id' => $payment->subscription_id, 'state' => 'pending']);
        $this->post($approve, $this->confirmation('২৫০.৫০'))->assertRedirect(route('admin.billing.index'));
        $approvedTerm = DB::table('subscriptions')->find($payment->subscription_id);
        $this->post($approve, $this->confirmation())->assertRedirect(route('admin.billing.index'));
        $this->assertDatabaseHas('subscriptions', [
            'id' => $approvedTerm->id, 'state' => 'active', 'starts_at' => $approvedTerm->starts_at, 'ends_at' => $approvedTerm->ends_at,
            'auto_renew' => false,
        ]);
        $this->assertDatabaseHas('subscription_payments', ['id' => $payment->id, 'state' => 'paid', 'external_ref' => 'DEMO/001']);
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'subscription.payment_approved')->count());
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'subscription.payment_submitted')->count());
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->post($url, $data)->assertRedirect($url);
        $this->assertDatabaseCount('subscription_payments', 1);
        $this->getJson(route('workspace.modules'))->assertExactJson(['modules' => ['M02']]);
    }

    public function test_a_payment_says_which_app_and_number_the_money_came_from(): void
    {
        $this->withoutVite();
        $this->shop('sender-shop');
        $this->plan();
        $url = route('subscription.billing.show', 'sender-shop');

        $this->post($url, [...$this->requestData(), 'wallet' => '', 'sender_number' => ''])->assertSessionHasErrors(['wallet', 'sender_number']);
        $this->post($url, [...$this->requestData(), 'wallet' => 'cash', 'sender_number' => '12345'])->assertSessionHasErrors(['wallet', 'sender_number']);
        $this->assertDatabaseCount('subscription_payments', 0);

        $this->post($url, [...$this->requestData(), 'wallet' => 'rocket', 'sender_number' => '+88০১৭১২-৩৪৫৬৭৮৯'])->assertSessionHasNoErrors();

        $this->assertDatabaseHas('subscription_payments', ['wallet' => 'rocket', 'sender_number' => '017123456789']);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->where('history.data.0.wallet', 'rocket')->where('history.data.0.sender', '017123456789'));
    }

    public function test_a_plan_bought_during_the_trial_starts_at_once_on_the_quote_that_was_paid(): void
    {
        $this->withoutVite();
        $this->travelTo(now()->startOfSecond());
        [$owner, $tenant, $branch] = $this->shop('trial-buyer');
        $this->plan('trial-plan');
        $bought = $this->plan('bought', modules: ['M03']);
        $this->post(route('subscription.trial', 'trial-buyer'), ['plan_code' => 'trial-plan'])->assertRedirect();
        $trial = DB::table('subscriptions')->where('tenant_id', $tenant)->firstOrFail();
        $url = route('subscription.billing.show', 'trial-buyer');
        $this->post($url, $this->requestData('bought'))->assertRedirect($url);
        $payment = DB::table('subscription_payments')->firstOrFail();
        DB::table('plans')->where('id', $bought)->update(['status' => 'retired', 'price' => '900.00', 'term_days' => 60]);
        DB::table('plan_modules')->where('plan_id', $bought)->update(['enabled' => false]);

        $this->travel(3)->days();
        $this->confirmReviewer($this->reviewer());
        $this->post(route('admin.billing.approve', $payment->id), $this->confirmation())->assertRedirect();

        $this->assertDatabaseHas('subscriptions', [
            'id' => $payment->subscription_id, 'state' => 'active',
            'starts_at' => now()->toDateTimeString(), 'ends_at' => now()->addDays(30)->toDateTimeString(),
        ]);
        $this->assertDatabaseHas('subscriptions', ['id' => $trial->id, 'state' => 'trial', 'ends_at' => now()->toDateTimeString()]);
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->getJson(route('workspace.modules'))->assertExactJson(['modules' => ['M03']]);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page->where('scheduled', null));
        $this->travel(30)->days();
        $this->getJson(route('workspace.modules'))->assertExactJson(['modules' => []]);
    }

    public function test_buying_another_paid_plan_switches_at_once_and_keeps_the_days_already_paid_for(): void
    {
        $this->travelTo(now()->startOfSecond());
        [$owner, $tenant, $branch] = $this->shop('switch-shop');
        $this->plan();
        $this->plan('bigger', modules: ['M02', 'M03']);
        $url = route('subscription.billing.show', 'switch-shop');
        $this->post($url, $this->requestData())->assertRedirect();
        $this->confirmReviewer($this->reviewer());
        $first = DB::table('subscription_payments')->firstOrFail();
        $this->post(route('admin.billing.approve', $first->id), $this->confirmation())->assertRedirect();

        $this->travel(7)->days();
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->post($url, $this->requestData('bigger', 'NEXT-002'))->assertRedirect();
        $this->confirmReviewer($this->reviewer());
        $next = DB::table('subscription_payments')->where('state', 'pending')->firstOrFail();
        $this->post(route('admin.billing.approve', $next->id), $this->confirmation())->assertRedirect();

        // 23 days were left on the first plan.
        $this->assertDatabaseHas('subscriptions', [
            'id' => $next->subscription_id, 'tenant_id' => $tenant,
            'starts_at' => now()->toDateTimeString(), 'ends_at' => now()->addDays(53)->toDateTimeString(),
        ]);
        $this->assertDatabaseHas('subscriptions', ['id' => $first->subscription_id, 'ends_at' => now()->toDateTimeString()]);
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->getJson(route('workspace.modules'))->assertExactJson(['modules' => ['M02', 'M03']]);
    }

    public function test_paid_renewal_adds_the_new_duration_after_the_current_paid_term(): void
    {
        $this->travelTo(now()->startOfSecond());
        [$owner, $tenant, $branch] = $this->shop('paid-renewal');
        $this->plan();
        $url = route('subscription.billing.show', 'paid-renewal');
        $this->post($url, $this->requestData())->assertRedirect();
        $this->confirmReviewer($this->reviewer());
        $first = DB::table('subscription_payments')->firstOrFail();
        $this->post(route('admin.billing.approve', $first->id), $this->confirmation())->assertRedirect();
        $this->travel(7)->days();
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->post($url, $this->requestData(reference: 'NEXT-002'))->assertRedirect();
        $this->confirmReviewer($this->reviewer());
        $next = DB::table('subscription_payments')->where('state', 'pending')->firstOrFail();
        $this->post(route('admin.billing.approve', $next->id), $this->confirmation())->assertRedirect();
        $this->assertDatabaseHas('subscriptions', [
            'id' => $next->subscription_id, 'tenant_id' => $tenant,
            'starts_at' => now()->addDays(23)->toDateTimeString(), 'ends_at' => now()->addDays(53)->toDateTimeString(),
        ]);
        // The renewal waits for its turn, and nothing else can be bought until then.
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->withoutVite()->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->where('scheduled.terms.price', '250.50')->where('scheduled.starts_at', now()->addDays(23)->toDateTimeString()));
        $this->from($url)->post($url, $this->requestData(reference: 'LATER-3'))->assertSessionHasErrors('plan_code');
    }

    public function test_duplicate_receipts_cannot_activate_two_shops_and_rejection_preserves_the_request(): void
    {
        [, $first] = $this->shop('duplicate-one');
        $this->plan();
        $this->post(route('subscription.billing.submit', 'duplicate-one'), $this->requestData())->assertRedirect();
        [, $second] = $this->shop('duplicate-two');
        $this->post(route('subscription.billing.submit', 'duplicate-two'), $this->requestData())->assertRedirect();
        $p1 = DB::table('subscription_payments')->where('tenant_id', $first)->firstOrFail();
        $p2 = DB::table('subscription_payments')->where('tenant_id', $second)->firstOrFail();

        $this->confirmReviewer($this->reviewer());
        $this->post(route('admin.billing.approve', $p1->id), $this->confirmation())->assertRedirect(route('admin.billing.index'));
        $this->from(route('admin.billing.index'))->post(route('admin.billing.approve', $p2->id), $this->confirmation())->assertSessionHasErrors('payment');
        $this->assertDatabaseHas('subscriptions', ['id' => $p2->subscription_id, 'state' => 'pending']);
        $this->assertDatabaseHas('subscription_payments', ['id' => $p2->id, 'state' => 'pending', 'external_ref' => null]);
        $reject = route('admin.billing.reject', $p2->id);
        $this->post($reject)->assertRedirect(route('admin.billing.index'));
        $this->post($reject)->assertRedirect(route('admin.billing.index'));
        $this->post(route('admin.billing.approve', $p2->id), $this->confirmation())->assertSessionHasErrors('payment');
        $this->assertDatabaseHas('subscriptions', ['id' => $p2->subscription_id, 'state' => 'canceled']);
        $this->assertDatabaseHas('subscription_payments', ['id' => $p2->id, 'state' => 'rejected', 'external_ref' => null]);
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'subscription.payment_rejected')->count());
    }

    public function test_billing_authorization_preserves_tenant_scope_and_separates_platform_capabilities(): void
    {
        $this->withoutVite();
        [$owner, , $branch] = $this->shop('private-billing');
        $data = $this->requestData();
        $this->plan();
        $this->post(route('subscription.billing.submit', 'private-billing'), $data)->assertRedirect();
        $payment = DB::table('subscription_payments')->firstOrFail();
        [, , $otherBranch] = $this->shop('other-billing');
        $this->get(route('subscription.billing.show', 'private-billing'))->assertNotFound();
        $this->post(route('subscription.billing.submit', 'private-billing'), $data)->assertNotFound();
        $this->actingAs($owner)->withSession(['workspace_branch' => $otherBranch])
            ->post(route('subscription.billing.submit', 'private-billing'), $data)->assertNotFound();
        $manager = User::factory()->create(['platform_plan_manager' => true]);
        $this->actingAs($manager)->get(route('admin.billing.index'))->assertForbidden();
        $this->actingAs($manager)->post(route('admin.billing.approve', $payment->id), $this->confirmation())->assertForbidden();

        $owner->forceFill(['platform_billing_reviewer' => true, 'two_factor_secret' => (new Google2FA)->generateSecretKey()])->save();
        $this->confirmReviewer($owner);
        $this->get(route('admin.billing.index'))->assertInertia(fn (AssertableInertia $page) => $page->has('payments.data', 0));
        $this->post(route('admin.billing.approve', $payment->id), $this->confirmation())->assertForbidden();
        $this->post(route('admin.billing.reject', $payment->id))->assertForbidden();
        $this->withSession(['workspace_branch' => $branch])->get(route('subscription.billing.show', 'private-billing'))
            ->assertInertia(fn (AssertableInertia $page) => $page->where('history.data.0.state', 'pending'));
        $this->assertDatabaseCount('subscription_payments', 1);
    }

    public function test_plan_capacity_is_rechecked_at_approval_and_reserved_for_the_next_term(): void
    {
        [$owner, $tenant, $branch] = $this->shop('capacity-billing');
        $this->plan('wide', branches: 3, staff: 3);
        $this->plan('small', branches: 1, staff: 1);
        $this->post(route('subscription.trial', 'capacity-billing'), ['plan_code' => 'wide'])->assertRedirect();
        $url = route('subscription.billing.show', 'capacity-billing');
        $this->from($url)->post($url, [...$this->requestData('small'), 'expected_amount' => '1.00'])->assertSessionHasErrors('plan_code');
        $this->post($url, $this->requestData('small'))->assertRedirect();
        $other = DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'SECOND', 'name_bn' => 'দ্বিতীয় শাখা', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $payment = DB::table('subscription_payments')->firstOrFail();
        $this->confirmReviewer($this->reviewer());
        $approval = route('admin.billing.approve', $payment->id);
        $this->from(route('admin.billing.index'))->post($approval, $this->confirmation())->assertSessionHasErrors('payment');
        DB::table('branches')->where('id', $other)->update(['status' => 'inactive', 'archived_at' => now()]);
        $this->post($approval, $this->confirmation())->assertRedirect();

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->from(route('manage.branches.index', 'capacity-billing'))->post(route('manage.branches.store', 'capacity-billing'), [
            'code' => 'NEW', 'name_bn' => 'নতুন শাখা',
        ])->assertSessionHasErrors('code');
        $staff = User::factory()->create();
        $this->from(route('manage.staff.index', 'capacity-billing'))->post(route('manage.staff.store', 'capacity-billing'), [
            'role' => 'operator', 'scope' => 'all', 'email' => $staff->email,
        ])->assertSessionHasErrors('email');
    }

    public function test_a_payment_cannot_reference_a_subscription_in_another_shop(): void
    {
        [, $tenant] = $this->shop('payment-owner');
        $this->plan();
        $this->post(route('subscription.billing.submit', 'payment-owner'), $this->requestData())->assertRedirect();
        [, $other] = $this->shop('payment-other');
        $this->expectException(QueryException::class);
        DB::table('subscription_payments')->where('tenant_id', $tenant)->update(['tenant_id' => $other]);
    }

    public function test_payment_approval_rolls_back_the_entire_change_if_audit_cannot_be_written(): void
    {
        $this->shop('audit-billing');
        $this->plan();
        $this->post(route('subscription.billing.submit', 'audit-billing'), $this->requestData())->assertRedirect();
        $payment = DB::table('subscription_payments')->firstOrFail();
        $this->confirmReviewer($this->reviewer());
        $failAudit = true;
        DB::listen(function (QueryExecuted $query) use (&$failAudit): void {
            if ($failAudit && in_array('subscription.payment_approved', $query->bindings, true)) {
                throw new RuntimeException('Audit append failed');
            }
        });
        $url = route('admin.billing.approve', $payment->id);
        $this->post($url, $this->confirmation())->assertServerError();
        $this->assertDatabaseHas('subscriptions', ['id' => $payment->subscription_id, 'state' => 'pending']);
        $this->assertDatabaseHas('subscription_payments', ['id' => $payment->id, 'state' => 'pending', 'external_ref' => null, 'paid_at' => null]);
        $failAudit = false;
        $this->post($url, $this->confirmation())->assertRedirect();
        $this->assertDatabaseHas('subscription_payments', ['id' => $payment->id, 'state' => 'paid', 'external_ref' => 'DEMO/001']);
    }

    public function test_billing_queue_loads_terms_in_constant_queries_with_pagination(): void
    {
        $this->withoutVite();
        $this->plan();
        $this->shop('queue-first');
        $this->post(route('subscription.billing.submit', 'queue-first'), $this->requestData())->assertRedirect();
        $reviewer = $this->reviewer();
        $this->confirmReviewer($reviewer);
        $url = route('admin.billing.index');
        $reads = 0;
        DB::listen(function (QueryExecuted $query) use (&$reads): void {
            if (preg_match('/^select\b.*\bfrom [\x60"]subscription_payments[\x60"]/i', $query->sql)) {
                $reads++;
            }
        });
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->component('PlatformBilling', shouldExist: false)->has('payments.data', 1));
        $this->assertSame(2, $reads);
        for ($i = 1; $i <= 15; $i++) {
            $slug = 'queue-'.$i;
            $this->shop($slug);
            $this->post(route('subscription.billing.submit', $slug), $this->requestData(reference: 'DEMO-'.$i))->assertRedirect();
        }
        $this->actingAs($reviewer->fresh());
        $reads = 0;
        $this->get($url.'?page=2')->assertInertia(fn (AssertableInertia $page) => $page
            ->has('payments.data', 1)->where('payments.total', 16)->where('payments.data.0.terms.price', '250.50'));
        $this->assertSame(2, $reads);
    }

    public function test_the_payment_screen_says_where_to_pay_from_a_platform_page(): void
    {
        $this->withoutVite();
        $this->plan();
        $this->shop('pay-where');
        $url = route('subscription.billing.show', 'pay-where');
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page->component('ShopBilling', shouldExist: false)->where('instructions', null));

        $page = DB::table('site_pages')->insertGetId([
            'scope_key' => SitePages::SCOPE, 'slug' => SitePages::PAYMENT_PAGE, 'title_bn' => 'টাকা পাঠানোর নিয়ম',
            'body_bn' => 'পরীক্ষার হিসাব নম্বর ০০০', 'state' => 'draft', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->get($url)->assertInertia(fn (AssertableInertia $inertia) => $inertia->where('instructions', null));
        DB::table('site_pages')->where('id', $page)->update(['state' => 'published', 'published_at' => now()]);
        $this->get($url)->assertInertia(fn (AssertableInertia $inertia) => $inertia->where('instructions.title', 'টাকা পাঠানোর নিয়ম')
            ->where('instructions.blocks.0.text', 'পরীক্ষার হিসাব নম্বর ০০০'));

        $this->assertNotContains(SitePages::PAYMENT_PAGE, SitePages::publishedSlugs());
        $this->assertSame([], SitePages::footer('bn'));
    }

    public function test_the_billing_desk_is_told_when_shops_have_no_payment_instructions(): void
    {
        $this->withoutVite();
        $reviewer = $this->reviewer();
        $this->actingAs($reviewer);
        $this->confirmReviewer($reviewer);

        $this->get(route('admin.billing.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('PlatformBilling', shouldExist: false)->where('instructions.published', false)->where('instructions.url', null));
        // A person who may also edit the public pages gets the address of the page to write.
        $editor = $this->reviewer();
        $editor->forceFill(['platform_plan_manager' => true])->save();
        $otp = (new Google2FA)->getCurrentOtp($editor->two_factor_secret);
        $this->actingAs($editor)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $otp])->assertSessionHasNoErrors();
        $this->actingAs($editor->fresh())->get(route('admin.billing.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('instructions.url', route('admin.pages.create', ['slug' => SitePages::PAYMENT_PAGE])));
    }

    /** @return array{User, int, int} */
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

    private function plan(string $code = 'starter', array $modules = ['M02'], int $branches = 2, int $staff = 4): int
    {
        $id = DB::table('plans')->insertGetId([
            'code' => $code, 'name_bn' => 'পরীক্ষার প্ল্যান', 'name_en' => 'Test plan', 'price' => '250.50', 'term_days' => 30,
            'trial_days' => 14, 'branch_limit' => $branches, 'staff_limit' => $staff, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('plan_modules')->insert(array_map(fn (string $module): array => [
            'plan_id' => $id, 'module_code' => $module, 'created_at' => now(), 'updated_at' => now(),
        ], $modules));

        return $id;
    }

    private function requestData(string $plan = 'starter', string $reference = 'demo/001'): array
    {
        return ['plan_code' => $plan, 'wallet' => 'bkash', 'sender_number' => '01700000000', 'reference' => $reference, 'expected_amount' => '250.50', 'idempotency_key' => Str::uuid()->toString()];
    }

    private function confirmation(string $amount = '250.50'): array
    {
        return ['confirmed_amount' => $amount, 'verified' => true];
    }

    private function reviewer(): User
    {
        return User::factory()->create(['platform_billing_reviewer' => true, 'two_factor_secret' => (new Google2FA)->generateSecretKey()]);
    }

    private function confirmReviewer(User $reviewer): void
    {
        $otp = (new Google2FA)->getCurrentOtp($reviewer->two_factor_secret);
        $this->actingAs($reviewer)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $otp])->assertRedirect(route('admin.billing.index'));
        $this->actingAs($reviewer->fresh());
    }
}
