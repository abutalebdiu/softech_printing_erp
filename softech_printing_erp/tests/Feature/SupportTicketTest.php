<?php

namespace Tests\Feature;

use App\Models\User;
use App\SupportTickets;
use App\TenantRoles;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class SupportTicketTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_owner_opens_a_ticket_and_only_the_given_fields_are_used(): void
    {
        $this->withoutVite();
        [$owner, $tenant] = $this->shop('help-shop');
        $this->actingAs($owner);

        $this->post(route('support.store', 'help-shop'), [
            'subject' => 'বিল বানানো যাচ্ছে না', 'body' => "প্রথম লাইন\n<script>alert(1)</script>", 'priority' => 'urgent',
            'tenant_id' => 999, 'state' => 'closed', 'assigned_user_id' => $owner->id,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $ticket = DB::table('support_tickets')->firstOrFail();
        $this->assertSame([$tenant, $owner->id, 'open', 'urgent', null], [$ticket->tenant_id, $ticket->opened_by, $ticket->state, $ticket->priority, $ticket->assigned_user_id]);
        $message = DB::table('ticket_messages')->firstOrFail();
        $this->assertSame([$tenant, $ticket->id, 0], [$message->tenant_id, $message->ticket_id, (int) $message->from_platform]);
        $audit = DB::table('audit_logs')->where('event_code', 'support.ticket_opened')->firstOrFail();
        $this->assertSame($owner->id, $audit->user_id);
        $this->assertStringNotContainsString('script', $audit->changes);

        $this->get(route('support.index', 'help-shop'))->assertInertia(fn (AssertableInertia $page) => $page->component('SupportTickets')->has('tickets.data', 1)
            ->where('tickets.data.0.url', route('support.show', ['help-shop', $ticket->id])));
        $this->get(route('support.show', ['help-shop', $ticket->id]))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('messages.0.body', "প্রথম লাইন\n<script>alert(1)</script>")->where('messages.0.author', $owner->name)->where('messages.0.from_platform', false)
            ->where('replyUrl', route('support.reply', ['help-shop', $ticket->id])));
    }

    public function test_invalid_tickets_are_refused_and_a_shop_cannot_pile_up_open_requests(): void
    {
        $this->withoutMiddleware(ThrottleRequests::class);
        [$owner] = $this->shop('limit-shop');
        $this->actingAs($owner);
        $url = route('support.store', 'limit-shop');
        $valid = ['subject' => 'একটি সমস্যা', 'body' => 'বিস্তারিত লেখা এখানে', 'priority' => 'normal'];

        $this->post($url, [...$valid, 'subject' => 'ab'])->assertSessionHasErrors('subject');
        $this->post($url, [...$valid, 'body' => ''])->assertSessionHasErrors('body');
        $this->post($url, [...$valid, 'priority' => 'critical'])->assertSessionHasErrors('priority');
        $this->post($url, [...$valid, 'subject' => str_repeat('a', 181)])->assertSessionHasErrors('subject');
        $this->post($url, [...$valid, 'body' => str_repeat('a', 4001)])->assertSessionHasErrors('body');
        $this->assertSame(0, DB::table('support_tickets')->count());

        for ($count = 1; $count <= SupportTickets::OPEN_LIMIT; $count++) {
            $this->post($url, $valid)->assertSessionHasNoErrors();
        }
        $this->post($url, $valid)->assertSessionHasErrors('subject');
        $this->assertSame(SupportTickets::OPEN_LIMIT, DB::table('support_tickets')->count());

        $first = DB::table('support_tickets')->orderBy('id')->value('id');
        $this->post(route('support.close', ['limit-shop', $first]))->assertRedirect();
        $this->post($url, $valid)->assertSessionHasNoErrors();
    }

    public function test_only_the_owner_of_that_shop_can_see_or_use_its_tickets(): void
    {
        $this->withoutVite();
        [$owner, $tenant] = $this->shop('mine-shop');
        [$other] = $this->shop('theirs-shop');
        $worker = User::factory()->create();
        $this->employee($tenant, $worker, null, 'manager');
        $this->actingAs($owner)->post(route('support.store', 'mine-shop'), ['subject' => 'আমার প্রশ্ন', 'body' => 'গোপন কথা এখানে', 'priority' => 'normal']);
        $id = DB::table('support_tickets')->value('id');

        foreach ([$other, $worker, User::factory()->create()] as $stranger) {
            $this->actingAs($stranger);
            $this->get(route('support.index', 'mine-shop'))->assertNotFound();
            $this->get(route('support.show', ['mine-shop', $id]))->assertNotFound();
            $this->post(route('support.reply', ['mine-shop', $id]), ['body' => 'আমি ঢুকতে চাই'])->assertNotFound();
            $this->post(route('support.close', ['mine-shop', $id]))->assertNotFound();
            $this->post(route('support.store', 'mine-shop'), ['subject' => 'অন্যের দোকানে', 'body' => 'অন্যের দোকানে লিখছি', 'priority' => 'normal'])->assertNotFound();
        }

        $this->actingAs($other);
        $this->get(route('support.show', ['theirs-shop', $id]))->assertNotFound();
        $this->post(route('support.reply', ['theirs-shop', $id]), ['body' => 'আমার দোকানের নামে'])->assertNotFound();
        $this->assertSame(1, DB::table('ticket_messages')->count());
        $this->get(route('support.index', 'theirs-shop'))->assertInertia(fn (AssertableInertia $page) => $page->has('tickets.data', 0));

        DB::table('tenants')->where('id', $tenant)->update(['status' => 'archived']);
        $this->actingAs($owner)->get(route('support.index', 'mine-shop'))->assertNotFound();
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'suspended']);
        $this->get(route('support.index', 'mine-shop'))->assertOk();
    }

    public function test_platform_team_needs_review_access_and_a_second_factor(): void
    {
        $this->withoutVite();
        [$owner] = $this->shop('queue-shop');
        $this->actingAs($owner)->post(route('support.store', 'queue-shop'), ['subject' => 'সাহায্য চাই', 'body' => 'অনেক সমস্যা হচ্ছে', 'priority' => 'normal']);
        $id = DB::table('support_tickets')->value('id');

        $this->get(route('admin.support.index'))->assertForbidden();
        $this->post(route('admin.support.reply', $id), ['body' => 'আমি মালিক'])->assertForbidden();

        [$billing] = $this->reviewer(['platform_shop_reviewer' => false, 'platform_billing_reviewer' => true]);
        $this->actingAs($billing)->get(route('admin.support.index'))->assertForbidden();

        [$reviewer, $code] = $this->reviewer();
        $this->actingAs($reviewer)->get(route('admin.support.index'))->assertRedirect(route('admin.two-factor.show'));
        $this->post(route('admin.support.reply', $id), ['body' => 'দ্বিতীয় ধাপ ছাড়া'])->assertRedirect(route('admin.two-factor.show'));
        $this->assertSame(1, DB::table('ticket_messages')->count());

        $this->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])->assertRedirect();
        $this->actingAs($reviewer->fresh())->get(route('admin.support.index'))->assertOk();
    }

    public function test_a_full_conversation_moves_the_ticket_between_open_answered_and_closed(): void
    {
        $this->withoutVite();
        [$owner, $tenant] = $this->shop('talk-shop');
        $this->actingAs($owner)->post(route('support.store', 'talk-shop'), ['subject' => 'পেমেন্টের প্রশ্ন', 'body' => 'টাকা পাঠিয়েছি কিন্তু প্ল্যান চালু হয়নি', 'priority' => 'normal']);
        $id = DB::table('support_tickets')->value('id');
        $reviewer = $this->signedInReviewer();

        $this->get(route('admin.support.index'))->assertInertia(fn (AssertableInertia $page) => $page->component('PlatformSupport')->where('state', 'open')
            ->has('tickets.data', 1)->where('tickets.data.0.shop_code', 'talk-shop')->where('tickets.data.0.assignee', null));
        $this->get(route('admin.support.show', $id))->assertInertia(fn (AssertableInertia $page) => $page->where('ticket.opener', $owner->name)->where('ticket.mine', false)
            ->where('ticket.assignUrl', route('admin.support.assign', [$id, 'take'])));

        $this->post(route('admin.support.reply', $id), ['body' => 'আমরা দেখছি।'])->assertRedirect(route('admin.support.show', $id))->assertSessionHasNoErrors();
        $ticket = DB::table('support_tickets')->find($id);
        $this->assertSame(['answered', $reviewer->id], [$ticket->state, $ticket->assigned_user_id]);
        $this->assertSame(1, (int) DB::table('ticket_messages')->where('from_platform', true)->count());

        $this->actingAs($owner)->get(route('support.show', ['talk-shop', $id]))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('messages.1.from_platform', true)->where('messages.1.author', null)->where('ticket.state', 'answered'));
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('supportAnswered', null)->where('shopMenu.urls.support', null));
        $this->withSession(['workspace_branch' => DB::table('branches')->where('tenant_id', $tenant)->value('id')])->get(route('dashboard'))
            ->assertInertia(fn (AssertableInertia $page) => $page->where('supportAnswered', 1)->where('shopMenu.urls.support', route('support.index', 'talk-shop')));

        $this->post(route('support.reply', ['talk-shop', $id]), ['body' => 'ধন্যবাদ, আমি রসিদের নম্বর পাঠাচ্ছি।'])->assertRedirect();
        $this->assertSame('open', DB::table('support_tickets')->where('id', $id)->value('state'));

        $this->actingAs($reviewer)->post(route('admin.support.close', $id))->assertRedirect();
        $closed = DB::table('support_tickets')->find($id);
        $this->assertSame('closed', $closed->state);
        $this->assertNotNull($closed->closed_at);
        $this->post(route('admin.support.reply', $id), ['body' => 'বন্ধের পরে'])->assertSessionHasErrors('body');
        $this->actingAs($owner)->post(route('support.reply', ['talk-shop', $id]), ['body' => 'বন্ধের পরে আমি'])->assertSessionHasErrors('body');
        $this->assertSame(3, DB::table('ticket_messages')->count());
        $this->get(route('support.show', ['talk-shop', $id]))->assertInertia(fn (AssertableInertia $page) => $page->where('replyUrl', null)->where('closeUrl', null));

        $events = DB::table('audit_logs')->where('subject_type', 'support_ticket')->orderBy('id')->pluck('event_code')->all();
        $this->assertSame(['support.ticket_opened', 'support.ticket_replied', 'support.ticket_replied', 'support.ticket_closed'], $events);
        $this->assertStringNotContainsString('রসিদ', (string) DB::table('audit_logs')->where('subject_type', 'support_ticket')->pluck('changes')->implode(' '));
    }

    public function test_platform_can_take_release_and_reprioritise_a_ticket_and_the_queue_puts_urgent_first(): void
    {
        $this->withoutVite();
        [$owner, $tenant] = $this->shop('order-shop');
        $this->actingAs($owner);
        foreach (['normal' => 'পুরনো সাধারণ', 'urgent' => 'জরুরি একটি'] as $priority => $subject) {
            $this->post(route('support.store', 'order-shop'), ['subject' => $subject, 'body' => 'বার্তার বিস্তারিত', 'priority' => $priority]);
        }
        $normal = DB::table('support_tickets')->where('priority', 'normal')->value('id');
        $urgent = DB::table('support_tickets')->where('priority', 'urgent')->value('id');
        DB::table('support_tickets')->where('id', $normal)->update(['last_message_at' => now()->subDays(3)]);
        $reviewer = $this->signedInReviewer();

        $this->get(route('admin.support.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('tickets.data.0.id', $urgent)->where('tickets.data.1.id', $normal));

        $this->post(route('admin.support.assign', [$normal, 'take']))->assertRedirect();
        $this->assertSame($reviewer->id, DB::table('support_tickets')->where('id', $normal)->value('assigned_user_id'));
        $this->get(route('admin.support.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('tickets.data.1.mine', true));
        $this->post(route('admin.support.assign', [$normal, 'release']))->assertRedirect();
        $this->assertNull(DB::table('support_tickets')->where('id', $normal)->value('assigned_user_id'));
        $this->post(route('admin.support.assign', [$normal, 'steal']))->assertNotFound();

        $this->post(route('admin.support.priority', $normal), ['priority' => 'urgent'])->assertRedirect();
        $this->assertSame('urgent', DB::table('support_tickets')->where('id', $normal)->value('priority'));
        $this->post(route('admin.support.priority', $normal), ['priority' => 'whenever'])->assertSessionHasErrors('priority');
        $this->assertDatabaseHas('audit_logs', ['event_code' => 'support.ticket_priority_changed', 'tenant_id' => $tenant, 'user_id' => $reviewer->id]);

        $this->get(route('admin.home'))->assertInertia(fn (AssertableInertia $page) => $page->where('support.waiting', 2)->where('support.urgent', 2)->where('support.answered', 0));
    }

    public function test_messages_cannot_point_at_another_shops_ticket(): void
    {
        [$owner, $tenant] = $this->shop('first-shop');
        [, $otherTenant] = $this->shop('second-shop');
        $this->actingAs($owner)->post(route('support.store', 'first-shop'), ['subject' => 'पहला', 'body' => 'বার্তার বিস্তারিত', 'priority' => 'normal']);
        $id = DB::table('support_tickets')->value('id');

        $this->expectException(QueryException::class);
        DB::table('ticket_messages')->insert([
            'tenant_id' => $otherTenant, 'ticket_id' => $id, 'author_user_id' => $owner->id, 'from_platform' => false, 'body' => 'ভুল দোকান', 'created_at' => now(),
        ]);
        $this->assertNotSame($tenant, $otherTenant);
    }

    public function test_support_pages_run_a_fixed_number_of_queries(): void
    {
        $this->withoutVite();
        [$owner] = $this->shop('count-shop');
        $this->actingAs($owner);
        $count = function (string $url): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->get($url)->assertOk();

            return count(DB::getQueryLog());
        };
        $open = fn (string $subject) => $this->post(route('support.store', 'count-shop'), ['subject' => $subject, 'body' => 'বার্তার বিস্তারিত', 'priority' => 'normal']);
        $open('প্রথম অনুরোধ');
        $open('দ্বিতীয় অনুরোধ');
        $id = DB::table('support_tickets')->orderBy('id')->value('id');
        $reviewer = $this->signedInReviewer();
        $this->post(route('admin.support.reply', $id), ['body' => 'একটি উত্তর']);

        $this->actingAs($owner);
        $small = [$count(route('support.index', 'count-shop')), $count(route('support.show', ['count-shop', $id]))];
        $this->actingAs($reviewer);
        $platform = [$count(route('admin.support.index')), $count(route('admin.support.show', $id))];
        $this->actingAs($owner);
        $open('তৃতীয় অনুরোধ');
        $open('চতুর্থ অনুরোধ');
        foreach (range(1, 5) as $number) {
            $this->post(route('support.reply', ['count-shop', $id]), ['body' => 'আরও একটি বার্তা '.$number]);
        }

        $this->assertSame($small, [$count(route('support.index', 'count-shop')), $count(route('support.show', ['count-shop', $id]))]);
        $this->actingAs($reviewer);
        $this->assertSame($platform, [$count(route('admin.support.index')), $count(route('admin.support.show', $id))]);
        $this->assertLessThanOrEqual(8, max([...$small, ...$platform]));
    }

    private function signedInReviewer(): User
    {
        [$reviewer, $code] = $this->reviewer();
        $this->actingAs($reviewer)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])->assertRedirect();
        $reviewer = $reviewer->fresh();
        $this->actingAs($reviewer);

        return $reviewer;
    }

    /**
     * @param  array<string, mixed>  $attributes
     * @return array{0: User, 1: string}
     */
    private function reviewer(array $attributes = ['platform_shop_reviewer' => true]): array
    {
        $authenticator = new Google2FA;
        $secret = $authenticator->generateSecretKey();

        return [User::factory()->create([...$attributes, 'two_factor_secret' => $secret]), $authenticator->getCurrentOtp($secret)];
    }

    /** @return array{0: User, 1: int, 2: int} */
    private function shop(string $slug, ?User $owner = null): array
    {
        $owner ??= User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertRedirect();
        $tenant = DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = DB::table('branches')->where('tenant_id', $tenant)->value('id');

        return [$owner, $tenant, $branch];
    }

    private function employee(int $tenant, User $user, ?int $branch, string $role): int
    {
        $id = DB::table('memberships')->insertGetId([
            'tenant_id' => $tenant, 'user_id' => $user->id, 'branch_id' => $branch, 'all_branches' => $branch === null,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);

        return $id;
    }
}
