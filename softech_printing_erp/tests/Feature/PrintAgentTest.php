<?php

namespace Tests\Feature;

use App\Models\User;
use App\PrintAgents;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Inertia\Testing\AssertableInertia;
use RuntimeException;
use Tests\Support\PrintShop;
use Tests\TestCase;

/** The shop PCs that print auto orders by themselves: how they are connected, what they are given and what they say. */
class PrintAgentTest extends TestCase
{
    use LazilyRefreshDatabase;
    use PrintShop;

    private const PRINTERS = ['all' => ['Mono Laser', 'Colour Ink'], 'mono' => 'Mono Laser', 'colour' => 'Colour Ink'];

    protected function setUp(): void
    {
        parent::setUp();
        $this->openPrintShop();
    }

    public function test_a_manager_connects_a_pc_with_a_code_that_is_shown_once(): void
    {
        [$owner, $tenant, $branch] = $this->shop('agent-connect');
        $this->printCounter($owner, $tenant, $branch);

        $this->actingAs($this->member($tenant, $branch, 'operator'))->withSession(['workspace_branch' => $branch])
            ->post(route('orders.agents.store'), ['name' => 'দোকানের PC'])->assertForbidden();

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->post(route('orders.agents.store'), ['name' => '  '])->assertSessionHasErrors('name');
        $this->post(route('orders.agents.store'), ['name' => " দোকানের\tPC "])
            ->assertRedirect(route('orders.index'))->assertSessionHasNoErrors();
        $code = null;
        $this->get(route('orders.index'))->assertInertia(function (AssertableInertia $page) use (&$code): void {
            $page->where('agents.canManage', true)->where('agents.code.name', 'দোকানের PC')
                ->where('agents.list.0.name', 'দোকানের PC')->where('agents.list.0.connected', false);
            $code = $page->toArray()['props']['agents']['code']['code'];
        });
        $this->assertSame(PrintAgents::CODE_LENGTH, strlen($code));
        $this->get(route('orders.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('agents.code', null));
        $this->assertDatabaseMissing('print_agents', ['pair_code_hash' => $code]);

        $this->becomeGuest();
        $this->pair('WRONG123')->assertStatus(422)->assertJson(['message' => 'code']);
        // Typed from the screen with small letters and a gap.
        $token = $this->pair(strtolower(substr($code, 0, 4).' '.substr($code, 4)))->assertOk()
            ->assertJson(['name' => 'দোকানের PC', 'shop' => 'পরীক্ষার দোকান', 'branch' => 'প্রধান শাখা'])->json('token');
        $this->assertSame(48, strlen($token));
        $this->assertDatabaseHas('print_agents', ['token_hash' => hash('sha256', $token), 'pair_code_hash' => null]);
        $this->assertDatabaseHas('audit_logs', ['event_code' => 'print.agent_connected']);
        // Used up.
        $this->pair($code)->assertStatus(422);

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->get(route('orders.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('agents.list.0.connected', true)->where('agents.list.0.online', true)
            ->where('agents.list.0.mono', 'Mono Laser')->where('agents.list.0.colour', 'Colour Ink'));
    }

    public function test_the_print_order_page_offers_the_agent_and_its_setup_guide(): void
    {
        [$owner, , $branch] = $this->shop('agent-download');

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->get(route('orders.index'))
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('agents.downloadUrl', fn (?string $url): bool => str_contains((string) $url, '/downloads/PrintAgent.exe?v='))
                ->where('agents.guideUrl', fn (?string $url): bool => str_contains((string) $url, '/downloads/print-agent-setup-bn.pdf?v=')));

        // What is offered has to be in the repository: a Windows program and a PDF.
        $this->assertSame('MZ', file_get_contents(public_path('downloads/PrintAgent.exe'), length: 2));
        $this->assertSame('%PDF', file_get_contents(public_path('downloads/print-agent-setup-bn.pdf'), length: 4));
    }

    public function test_an_old_code_connects_nothing_and_a_branch_has_only_so_many_pcs(): void
    {
        [$owner, $tenant, $branch] = $this->shop('agent-old-code');
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $code = $this->code('PC');
        $this->travel(PrintAgents::CODE_MINUTES + 1)->minutes();
        $this->pair($code)->assertStatus(422);

        foreach (range(2, PrintAgents::MAX_AGENTS) as $number) {
            $this->code('PC '.$number);
        }
        $this->post(route('orders.agents.store'), ['name' => 'আরেকটা'])
            ->assertSessionHasErrors(['name' => __('orders.agent_limit', ['max' => PrintAgents::MAX_AGENTS], 'bn')]);
        $this->assertDatabaseCount('print_agents', PrintAgents::MAX_AGENTS);
    }

    public function test_a_pc_takes_a_whole_order_and_reports_each_file(): void
    {
        [$owner, $tenant, $branch] = $this->shop('agent-print');
        $counter = $this->autoCounter($owner, $tenant, $branch);
        $token = $this->connectedPc($owner, $branch);
        $this->becomeGuest();
        $this->send($counter, [$this->png(), $this->pdf()], ['print' => [['colour' => '0', 'copies' => '3'], ['colour' => '1', 'copies' => '1']]]);
        $this->assertDatabaseHas('queue_tokens', ['state' => 'new', 'auto' => true]);
        [$picture, $document] = DB::table('print_jobs')->orderBy('id')->pluck('id')->map(fn (mixed $id): int => (int) $id)->all();

        $this->withoutToken()->postJson(route('agent.poll'))->assertUnauthorized();
        $this->withToken(str_repeat('x', 48))->postJson(route('agent.poll'))->assertUnauthorized();
        // Not the PC's to fetch before it has taken the order.
        $this->withToken($token)->get(route('agent.file', $picture))->assertNotFound();

        $order = $this->poll($token)->assertJson(['paused' => false])->json('order');
        $this->assertSame([1, 'করিম', 20], [$order['number'], $order['customer'], $order['pageLimit']]);
        $this->assertSame([$picture, $document], array_column($order['jobs'], 'id'));
        $this->assertSame(
            ['kind' => 'image', 'unscanned' => false, 'colour' => false, 'copies' => 3, 'sides' => 1, 'paper' => 'A4', 'range' => ''],
            array_intersect_key($order['jobs'][0], array_flip(['kind', 'colour', 'copies', 'sides', 'paper', 'range', 'unscanned'])),
        );
        $this->assertSame('printing', DB::table('queue_tokens')->value('state'));
        $this->assertSame(['sending', 'sending'], $this->states());

        $file = $this->withToken($token)->get(route('agent.file', $document))->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->assertStringStartsWith('%PDF-1.4', $file->streamedContent());

        $this->report($token, $picture, ['status' => 'printed', 'pages' => 1])->assertOk();
        $this->assertSame('printing', DB::table('queue_tokens')->value('state'));
        $this->report($token, $document, ['status' => 'printed', 'pages' => 4])->assertOk();
        $this->assertSame('ready', DB::table('queue_tokens')->value('state'));
        $this->assertSame(4, json_decode(DB::table('print_jobs')->where('id', $document)->value('settings'), true)['pages']);
        $this->assertDatabaseHas('audit_logs', ['event_code' => 'print.order_printed', 'user_id' => null]);
        $this->withToken($token)->get(route('agent.file', $document))->assertNotFound();
        $this->assertNull($this->poll($token)->json('order'));
    }

    public function test_a_pc_is_given_only_auto_orders_the_oldest_first(): void
    {
        [$owner, $tenant, $branch] = $this->shop('agent-auto-only');
        $plain = $this->printCounter($owner, $tenant, $branch, 'কাউন্টার ১');
        $auto = $this->autoCounter($owner, $tenant, $branch, 'কাউন্টার ২');
        $token = $this->connectedPc($owner, $branch);
        $this->becomeGuest();
        $this->send($plain);
        $this->send($auto);
        $this->send($auto);

        $this->assertSame(2, $this->poll($token)->json('order.number'));
        $this->assertSame(['waiting', 'sending', 'waiting'], $this->states());
    }

    public function test_a_file_that_could_not_be_printed_waits_for_staff_and_can_be_sent_again(): void
    {
        [$owner, $tenant, $branch] = $this->shop('agent-held');
        $counter = $this->autoCounter($owner, $tenant, $branch);
        $token = $this->connectedPc($owner, $branch);
        $this->becomeGuest();
        $this->send($counter);
        $job = (int) $this->poll($token)->json('order.jobs.0.id');
        $order = (int) DB::table('queue_tokens')->value('id');

        $this->report($token, $job, ['status' => 'held'])->assertStatus(422);
        $this->report($token, $job, ['status' => 'held', 'problem' => 'bored'])->assertStatus(422);
        $this->report($token, $job, ['status' => 'held', 'problem' => 'too_many_pages'])->assertOk();
        $this->assertSame('new', DB::table('queue_tokens')->value('state'));
        $this->assertNull($this->poll($token)->json('order'));

        $operator = $this->member($tenant, $branch, 'operator');
        $this->actingAs($operator)->withSession(['workspace_branch' => $branch]);
        $this->get(route('orders.index', ['order' => $order]))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('orders.data.0.held', 1)->where('orders.data.0.auto', true)->where('order.auto', true)
            ->where('order.jobs.0.state', 'held')->where('order.jobs.0.problem', 'too_many_pages')
            ->where('order.jobs.0.agent', 'PC')->where('order.jobs.0.stuck', false));
        $this->post(route('orders.retry', $order))->assertSessionHasNoErrors();
        $this->assertDatabaseHas('audit_logs', ['event_code' => 'print.order_resent', 'user_id' => $operator->id]);

        $this->becomeGuest();
        // Staff have seen how long it is, so the limit no longer stops it.
        $this->assertSame(0, $this->poll($token)->json('order.pageLimit'));
        $this->report($token, $job, ['status' => 'printed', 'pages' => 40])->assertOk();
        $this->assertSame('ready', DB::table('queue_tokens')->value('state'));
    }

    public function test_a_file_whose_fate_is_not_known_is_never_printed_again_by_itself(): void
    {
        [$owner, $tenant, $branch] = $this->shop('agent-unsure');
        $counter = $this->autoCounter($owner, $tenant, $branch);
        $token = $this->connectedPc($owner, $branch);
        $this->becomeGuest();
        $this->send($counter);
        $job = (int) $this->poll($token)->json('order.jobs.0.id');

        // The PC asks again without having said what became of it, as after a power cut.
        $this->assertNull($this->poll($token)->json('order'));
        $this->assertDatabaseHas('print_jobs', ['id' => $job, 'state' => 'held', 'problem' => 'unsure']);
        $this->assertNull($this->poll($token)->json('order'));

        // Its note of a print it had made reaches the server late, and is believed.
        $this->report($token, $job, ['status' => 'printed', 'pages' => 1])->assertOk();
        $this->assertDatabaseHas('print_jobs', ['id' => $job, 'state' => 'printed', 'problem' => null]);
        $this->assertSame('ready', DB::table('queue_tokens')->value('state'));
        // Nothing said later takes that back.
        $this->report($token, $job, ['status' => 'held', 'problem' => 'failed'])->assertOk();
        $this->assertDatabaseHas('print_jobs', ['id' => $job, 'state' => 'printed']);
    }

    public function test_staff_take_an_auto_order_only_when_no_pc_is_printing_it(): void
    {
        [$owner, $tenant, $branch] = $this->shop('agent-take');
        $counter = $this->autoCounter($owner, $tenant, $branch);
        $token = $this->connectedPc($owner, $branch);
        $this->becomeGuest();
        $this->send($counter);
        $this->send($counter);
        [$first, $second] = DB::table('queue_tokens')->orderBy('id')->pluck('id')->map(fn (mixed $id): int => (int) $id)->all();
        $job = (int) $this->poll($token)->json('order.jobs.0.id');

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $busy = ['order' => __('orders.with_agent', [], 'bn')];
        $this->post(route('orders.start', $first))->assertSessionHasErrors($busy);
        $this->post(route('orders.take', $first))->assertSessionHasErrors($busy);
        $this->post(route('orders.printed', $first), [
            'sides' => 1, 'paper' => 'A4', 'jobs' => [['id' => $job, 'colour' => false, 'copies' => 1, 'range' => null, 'pages' => 1]],
        ])->assertSessionHasErrors($busy);
        $this->assertDatabaseHas('print_jobs', ['id' => $job, 'state' => 'sending']);

        // One that no PC has taken yet is theirs at once, and no PC gets it afterwards.
        $this->post(route('orders.take', $second))->assertSessionHasNoErrors();
        $this->assertDatabaseHas('queue_tokens', ['id' => $second, 'auto' => false, 'state' => 'new']);

        // The PC goes quiet with the first in hand.
        $this->travel(PrintAgents::ONLINE_SECONDS + 1)->seconds();
        $this->get(route('orders.index', ['order' => $first]))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('order.jobs.0.stuck', true)->where('agents.list.0.online', false));
        $this->post(route('orders.start', $first))->assertSessionHasNoErrors();
        $this->assertDatabaseHas('queue_tokens', ['id' => $first, 'auto' => false, 'state' => 'printing']);
        $this->assertDatabaseHas('print_jobs', ['id' => $job, 'state' => 'held', 'problem' => 'unsure']);

        $this->becomeGuest();
        $this->assertNull($this->poll($token)->json('order'));
    }

    public function test_the_shop_can_stop_every_pc_and_start_them_again(): void
    {
        [$owner, $tenant, $branch] = $this->shop('agent-pause');
        $counter = $this->autoCounter($owner, $tenant, $branch);
        $token = $this->connectedPc($owner, $branch);
        $this->becomeGuest();
        $this->send($counter);
        $job = (int) $this->poll($token)->json('order.jobs.0.id');

        $this->actingAs($this->member($tenant, $branch, 'operator'))->withSession(['workspace_branch' => $branch])
            ->post(route('orders.agents.pause'), ['paused' => true])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('audit_logs', ['event_code' => 'print.agents_paused']);
        $this->becomeGuest();
        $this->withToken($token)->postJson(route('agent.ping'))->assertOk()->assertExactJson(['paused' => true, 'jobs' => [$job]]);
        // What it had not yet begun it gives back untouched.
        $this->report($token, $job, ['status' => 'released'])->assertOk();
        $this->assertDatabaseHas('print_jobs', ['id' => $job, 'state' => 'waiting', 'print_agent_id' => null]);
        $this->assertSame('new', DB::table('queue_tokens')->value('state'));
        $this->poll($token)->assertExactJson(['paused' => true, 'order' => null]);

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->post(route('orders.agents.pause'), ['paused' => false]);
        $this->becomeGuest();
        $this->assertSame($job, $this->poll($token)->json('order.jobs.0.id'));
    }

    public function test_a_pc_is_kept_to_its_own_shop_and_branch(): void
    {
        [$owner, $tenant, $branch] = $this->shop('agent-own');
        $second = $this->branch($tenant, 'b2');
        $counter = $this->autoCounter($owner, $tenant, $branch);
        $mine = $this->connectedPc($owner, $branch);
        $nextDoor = $this->connectedPc($owner, $second);
        [$stranger, , $elsewhere] = $this->shop('agent-other');
        $theirs = $this->connectedPc($stranger, $elsewhere);
        $this->becomeGuest();
        $this->send($counter);

        $this->assertNull($this->poll($nextDoor)->json('order'));
        $this->assertNull($this->poll($theirs)->json('order'));
        $job = (int) $this->poll($mine)->json('order.jobs.0.id');
        foreach ([$nextDoor, $theirs] as $token) {
            $this->withToken($token)->get(route('agent.file', $job))->assertNotFound();
            $this->report($token, $job, ['status' => 'printed'])->assertNotFound();
        }
        $this->assertDatabaseHas('print_jobs', ['id' => $job, 'state' => 'sending']);

        // Another shop's manager cannot touch the PC, nor one of another branch of this one.
        $agent = (int) DB::table('print_agents')->where('token_hash', hash('sha256', $mine))->value('id');
        foreach ([[$stranger, $elsewhere], [$owner, $second]] as [$user, $selected]) {
            $this->actingAs($user)->withSession(['workspace_branch' => $selected]);
            $this->post(route('orders.agents.revoke', $agent))->assertNotFound();
            $this->post(route('orders.agents.code', $agent))->assertNotFound();
        }

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->post(route('orders.agents.revoke', $agent))
            ->assertRedirect(route('orders.index'));
        $this->assertDatabaseHas('print_jobs', ['id' => $job, 'state' => 'held', 'problem' => 'unsure']);
        $this->becomeGuest();
        $this->poll($mine)->assertUnauthorized();
    }

    public function test_a_plan_without_print_orders_stops_the_pcs(): void
    {
        [$owner, $tenant, $branch] = $this->shop('agent-plan');
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $waiting = $this->code('নতুন PC');
        $token = $this->connectedPc($owner, $branch);
        $this->becomeGuest();
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M11']])]);

        $this->poll($token)->assertUnauthorized();
        $this->pair($waiting)->assertStatus(422);
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M11', 'M14']])]);
        // The code was not used up by the refusal.
        $this->pair($waiting)->assertOk();
    }

    public function test_an_auto_counter_offers_no_colour_while_no_pc_has_a_colour_printer(): void
    {
        [$owner, $tenant, $branch] = $this->shop('agent-mono');
        $auto = $this->autoCounter($owner, $tenant, $branch, 'কাউন্টার ১');
        $byHand = $this->printCounter($owner, $tenant, $branch, 'কাউন্টার ২');
        $offered = function (array $counter, bool $colour): void {
            $this->get($counter['url'])->assertInertia(fn (AssertableInertia $page) => $page->where('colour', $colour));
        };
        $this->becomeGuest();
        // Nothing is known before a PC is connected.
        $offered($auto, true);

        $token = $this->connectedPc($owner, $branch);
        $printers = fn (?string $colour) => $this->withToken($token)
            ->postJson(route('agent.poll'), ['printers' => [...self::PRINTERS, 'colour' => $colour]])->assertOk();
        $printers(null);
        $this->becomeGuest();
        $offered($auto, false);
        // Staff choose the printer there, so nothing changes.
        $offered($byHand, true);

        $this->send($auto);
        $this->send($byHand);
        $this->assertSame([false, true], $this->colours());
        // A page opened while colour was still offered asked for it: that is kept, and waits for staff.
        $this->send($auto, null, ['print' => [['colour' => '1', 'copies' => '1']]]);
        $this->assertSame([false, true, true], $this->colours());

        $printers('Colour Ink');
        $this->becomeGuest();
        $offered($auto, true);
        $this->send($auto);
        $this->assertSame([false, true, true, true], $this->colours());
    }

    public function test_a_counter_is_switched_to_auto_print_with_its_page_limit(): void
    {
        [$owner, $tenant, $branch] = $this->shop('agent-mode');
        $counter = $this->printCounter($owner, $tenant, $branch);
        $mode = route('transfer.counters.mode', $counter['id']);

        foreach ([0, 501, 'many'] as $wrong) {
            $this->post($mode, ['mode' => 'auto', 'auto_max_pages' => $wrong])->assertSessionHasErrors('auto_max_pages');
        }
        $this->post($mode, ['mode' => 'auto', 'auto_max_pages' => 50])->assertSessionHasNoErrors();
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('counters.list.0.mode', 'auto')->where('counters.list.0.autoMaxPages', 50)->where('counters.hasAgent', false));
        $token = $this->connectedPc($owner, $branch);
        $this->get(route('transfer.studio'))->assertInertia(fn (AssertableInertia $page) => $page->where('counters.hasAgent', true));

        $this->becomeGuest();
        $this->send($counter);
        $this->assertSame(50, $this->poll($token)->json('order.pageLimit'));
    }

    public function test_one_sender_has_only_so_many_pages_printed_by_itself_in_a_day(): void
    {
        [$owner, $tenant, $branch] = $this->shop('agent-allowance');
        $counter = $this->autoCounter($owner, $tenant, $branch);
        $this->post(route('transfer.counters.mode', $counter['id']), ['mode' => 'auto', 'auto_max_pages' => 2])->assertSessionHasNoErrors();
        $token = $this->connectedPc($owner, $branch);
        $this->becomeGuest();
        $twoCopies = ['print' => [['colour' => '0', 'copies' => '2']]];

        // Three orders of two pages use up three times the limit of one order.
        for ($sent = 1; $sent <= 3; $sent++) {
            $this->send($counter, null, $twoCopies);
            $order = $this->poll($token)->json('order');
            $this->assertSame([$sent, 2], [$order['number'], $order['pageLimit']]);
            $this->report($token, $order['jobs'][0]['id'], ['status' => 'printed', 'pages' => 1])->assertOk();
        }

        // The next one is not handed out: it waits for staff, and someone else's order goes past it.
        $this->send($counter, null, $twoCopies);
        $this->assertNull($this->poll($token)->json('order'));
        $this->assertDatabaseHas('print_jobs', ['state' => 'held', 'problem' => 'too_many_pages']);
        $this->withServerVariables(['REMOTE_ADDR' => '10.9.0.9'])->send($counter, null, $twoCopies);
        $other = $this->poll($token)->json('order');
        $this->assertSame([5, 2], [$other['number'], $other['pageLimit']]);
        $this->report($token, $other['jobs'][0]['id'], ['status' => 'printed', 'pages' => 1])->assertOk();

        // Staff who send it again have looked at it.
        $held = DB::table('queue_tokens')->where('token_no', 4)->value('id');
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->post(route('orders.retry', $held))->assertSessionHasNoErrors();
        $again = $this->poll($token)->json('order');
        $this->assertSame([4, 0], [$again['number'], $again['pageLimit']]);
    }

    public function test_an_order_that_waited_hours_for_a_pc_is_left_to_staff(): void
    {
        [$owner, $tenant, $branch] = $this->shop('agent-late');
        $counter = $this->autoCounter($owner, $tenant, $branch);
        $token = $this->connectedPc($owner, $branch);
        $this->becomeGuest();
        $this->send($counter);

        // The PC was off: the order is not printed hours later.
        $this->travel(PrintAgents::AUTO_WAIT_HOURS * 60 + 1)->minutes();
        $this->send($counter);
        $this->assertSame(2, $this->poll($token)->json('order.number'));
        $this->assertSame(['held', 'sending'], $this->states());
        $this->assertDatabaseHas('print_jobs', ['state' => 'held', 'problem' => 'waited_too_long']);
        $this->report($token, (int) DB::table('print_jobs')->where('state', 'sending')->value('id'), ['status' => 'printed', 'pages' => 1])->assertOk();

        // Sent again by staff, it is taken like a new one.
        $late = DB::table('queue_tokens')->where('token_no', 1)->value('id');
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->post(route('orders.retry', $late))->assertSessionHasNoErrors();
        $this->assertSame(1, $this->poll($token)->json('order.number'));
    }

    public function test_a_pc_back_in_touch_is_told_which_files_are_still_its_to_print(): void
    {
        [$owner, $tenant, $branch] = $this->shop('agent-in-hand');
        $counter = $this->autoCounter($owner, $tenant, $branch);
        $token = $this->connectedPc($owner, $branch);
        $this->becomeGuest();
        $this->send($counter, [$this->png(), $this->pdf()]);
        $jobs = array_column($this->poll($token)->json('order.jobs'), 'id');
        $this->withToken($token)->postJson(route('agent.ping'))->assertExactJson(['paused' => false, 'jobs' => $jobs]);

        // Out of reach long enough to look switched off, and staff take the order to print themselves.
        $this->travel(PrintAgents::ONLINE_SECONDS + 1)->seconds();
        $order = DB::table('queue_tokens')->value('id');
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->post(route('orders.take', $order))->assertSessionHasNoErrors();
        $this->becomeGuest();

        $this->withToken($token)->postJson(route('agent.ping'))->assertExactJson(['paused' => false, 'jobs' => []]);
        $this->report($token, $jobs[0], ['status' => 'held', 'problem' => 'not_downloaded'])->assertOk();
    }

    public function test_the_migration_is_not_rolled_back_once_a_pc_has_printed(): void
    {
        [$owner, $tenant, $branch] = $this->shop('agent-rollback');
        $counter = $this->autoCounter($owner, $tenant, $branch);
        $token = $this->connectedPc($owner, $branch);
        $this->becomeGuest();
        $this->send($counter);
        $this->poll($token);
        $migration = require database_path('migrations/2026_12_28_154123_create_print_agents_table.php');

        $this->expectException(RuntimeException::class);
        $migration->down();
    }

    /** @return array{id: int, url: string, code: string} */
    private function autoCounter(User $owner, int $tenant, int $branch, string $name = 'কাউন্টার ১'): array
    {
        $counter = $this->makeCounter($owner, $tenant, $branch, $name);
        $this->post(route('transfer.counters.mode', $counter['id']), ['mode' => 'auto'])->assertSessionHasNoErrors();

        return $counter;
    }

    /** Adds a PC at the branch the manager is at, and gives the code to connect it with. */
    private function code(string $name): string
    {
        $this->post(route('orders.agents.store'), ['name' => $name])->assertSessionHasNoErrors();

        return session('print.agent_code.code');
    }

    /** A PC of that branch, connected. Leaves the manager signed in there. */
    private function connectedPc(User $owner, int $branch): string
    {
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);

        return $this->pair($this->code('PC'))->assertOk()->json('token');
    }

    private function pair(string $code): TestResponse
    {
        return $this->postJson(route('agent.pair'), ['code' => $code, 'printers' => self::PRINTERS]);
    }

    private function poll(string $token): TestResponse
    {
        return $this->withToken($token)->postJson(route('agent.poll'), ['printers' => self::PRINTERS]);
    }

    /** @param array<string, mixed> $body */
    private function report(string $token, int $job, array $body): TestResponse
    {
        return $this->withToken($token)->postJson(route('agent.result', $job), $body);
    }

    /** @return list<bool> whether each file is wanted in colour */
    private function colours(): array
    {
        return DB::table('print_jobs')->orderBy('id')->get()
            ->map(fn (object $job): bool => json_decode($job->settings, true)['colour'])->all();
    }

    /** @return list<string> */
    private function states(): array
    {
        return DB::table('print_jobs')->orderBy('id')->pluck('state')->all();
    }
}
