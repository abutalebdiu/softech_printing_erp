<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use RuntimeException;
use Tests\Support\PrintShop;
use Tests\TestCase;

class PrintBillTest extends TestCase
{
    use LazilyRefreshDatabase;
    use PrintShop;

    private const MODULES = ['M11', 'M12', 'M13', 'M14'];

    protected function setUp(): void
    {
        parent::setUp();
        $this->openPrintShop();
    }

    public function test_anyone_who_works_in_the_shop_can_take_the_money_with_nothing_set_up(): void
    {
        [$owner, $tenant, $branch] = $this->shop('bill-roles', self::MODULES);
        $counter = $this->printCounter($owner, $tenant, $branch);

        foreach (['owner', 'manager', 'operator', 'cashier', 'accountant'] as $role) {
            $order = $this->printedOrder($counter, $owner, $branch);
            $user = $role === 'owner' ? $owner : $this->member($tenant, $branch, $role);
            $this->as($user, $branch)->post(route('print-bills.post', $order), $this->bill())
                ->assertRedirect(route('print-bills.index', ['order' => $order]))->assertSessionHasNoErrors();

            $row = DB::table('queue_tokens')->find($order);
            $this->assertSame('done', $row->state, $role);
            $this->assertDatabaseHas('invoices', ['id' => $row->invoice_id, 'customer_id' => null, 'state' => 'posted', 'total' => '15.00']);
            $this->assertDatabaseHas('payments', ['invoice_id' => $row->invoice_id, 'amount' => '15.00', 'method' => 'cash', 'direction' => 'receipt']);
            $this->assertDatabaseHas('audit_logs', ['event_code' => 'print.order_billed', 'user_id' => $user->id, 'subject_ref' => (string) $order]);
        }
        // No service list and no customer record was needed for any of them.
        $this->assertDatabaseCount('services', 0);
        $this->assertDatabaseCount('customers', 0);
    }

    public function test_the_bill_starts_with_the_printed_pages_and_the_shops_own_prices(): void
    {
        [$owner, $tenant, $branch] = $this->shop('bill-lines', self::MODULES);
        $counter = $this->printCounter($owner, $tenant, $branch);
        $operator = $this->member($tenant, $branch, 'operator');
        $this->as($operator, $branch)->post(route('orders.prices'), ['prices' => ['A4_bw' => '1']])->assertForbidden();
        $this->get(route('orders.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('prices', null));

        $this->as($owner, $branch)->post(route('orders.prices'), ['prices' => ['A5_bw' => '1']])->assertSessionHasErrors('prices');
        $this->post(route('orders.prices'), ['prices' => ['A4_bw' => 'ten']])->assertSessionHasErrors('prices.A4_bw');
        $this->post(route('orders.prices'), ['prices' => ['A4_bw' => '২.৫', 'A4_colour' => '']])->assertSessionHasNoErrors();
        $this->assertSame(['A4_bw' => '2.50'], json_decode(DB::table('tenants')->where('id', $tenant)->value('settings'), true)['print_prices']);
        $this->assertDatabaseHas('audit_logs', ['event_code' => 'print.prices_saved', 'user_id' => $owner->id]);

        $order = $this->printedOrder($counter, $owner, $branch, [
            ['pages' => 2, 'copies' => 3, 'colour' => false], ['pages' => 1, 'copies' => 2, 'colour' => true],
        ]);
        $this->as($operator, $branch)->get(route('orders.index', ['order' => $order]))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('order.bill.invoice', null)->where('order.bill.printed', 2)->where('order.bill.unprinted', 0)
            ->has('order.bill.lines', 2)
            ->where('order.bill.lines.0', ['kind' => 'A4_bw', 'label' => 'প্রিন্ট সাদাকালো A4', 'label_en' => 'Black and white print A4', 'price' => '2.50', 'quantity' => 6])
            ->where('order.bill.lines.1.kind', 'A4_colour')->where('order.bill.lines.1.price', null)->where('order.bill.lines.1.quantity', 2));

        $category = DB::table('service_categories')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'BIND', 'name_bn' => 'বাঁধাই', 'sort_order' => 0, 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $service = DB::table('services')->insertGetId([
            'tenant_id' => $tenant, 'category_id' => $category, 'code' => 'spiral', 'name_bn' => 'স্পাইরাল বাঁধাই', 'name_en' => 'Spiral binding',
            'unit' => 'item', 'base_price' => '30.00', 'active' => true, 'is_public' => false, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->get(route('orders.index', ['order' => $order]))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('order.bill.extras.0.id', $service)->where('order.bill.extras.0.price', '30.00'));

        $items = [
            ['kind' => 'A4_bw', 'quantity' => '৬', 'price' => '২.৫০'],
            ['kind' => 'A4_colour', 'quantity' => '2', 'price' => '10'],
            ['service_id' => $service, 'quantity' => '1', 'price' => '25'],
            ['label' => 'লেমিনেশন', 'quantity' => '2', 'price' => '20'],
        ];
        $this->post(route('print-bills.post', $order), $this->bill(['from' => 'orders', 'tab' => 'ready', 'items' => $items, 'received' => '100']))
            ->assertRedirect(route('orders.index', ['tab' => 'ready', 'order' => $order]))->assertSessionHasNoErrors();

        $invoice = DB::table('queue_tokens')->where('id', $order)->value('invoice_id');
        $this->assertSame(['প্রিন্ট সাদাকালো A4', 'প্রিন্ট রঙিন A4', 'স্পাইরাল বাঁধাই', 'লেমিনেশন'],
            DB::table('invoice_items')->where('invoice_id', $invoice)->orderBy('id')->pluck('label_snapshot')->all());
        $this->assertEquals(100, DB::table('invoices')->where('id', $invoice)->value('total'));
        $this->get(route('orders.index', ['order' => $order]))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('order.bill.invoice.total', '100.00')->where('order.bill.invoice.due', '0.00')->has('order.bill.invoice.items', 4)
            ->where('order.bill.invoice.shop.name_bn', 'পরীক্ষার দোকান')->where('order.bill.lines', [])
            ->where('orders.data', []));
        $this->get(route('orders.index', ['tab' => 'done']))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('orders.data.0.money', ['state' => 'paid', 'due' => null]));
        // The invoice's own page names the token it bills.
        $this->as($owner, $branch)->get(route('invoices.show', $invoice))->assertInertia(fn (AssertableInertia $page) => $page->where('token.number', 1));
    }

    public function test_the_rest_of_a_print_bill_can_be_given_as_a_discount(): void
    {
        [$owner, $tenant, $branch] = $this->shop('bill-less', self::MODULES);
        $order = $this->printedOrder($this->printCounter($owner, $tenant, $branch), $owner, $branch);

        $this->as($owner, $branch)->post(route('print-bills.post', $order), $this->bill(['received' => '12', 'rest' => 'discount']))
            ->assertSessionHasNoErrors();

        $invoice = DB::table('invoices')->sole();
        $this->assertEquals([15, 3, 12], [$invoice->subtotal, $invoice->discount, $invoice->total]);
        $this->get(route('print-bills.index', ['order' => $order]))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('bill.invoice.discount', '3.00')->where('bill.invoice.due', '0.00'));
    }

    public function test_part_of_the_money_leaves_the_rest_due_under_the_customers_name(): void
    {
        [$owner, $tenant, $branch] = $this->shop('bill-due', self::MODULES);
        $counter = $this->printCounter($owner, $tenant, $branch);
        $order = $this->printedOrder($counter, $owner, $branch);
        $cashier = $this->member($tenant, $branch, 'cashier');
        $this->as($cashier, $branch)->post(route('print-bills.post', $order), $this->bill(['received' => '5', 'save_customer' => true]))
            ->assertSessionHasNoErrors();

        $customer = DB::table('customers')->sole();
        $this->assertSame(['করিম', '+8801712345678'], [$customer->name, $customer->phone]);
        $invoice = DB::table('queue_tokens')->where('id', $order)->value('invoice_id');
        $this->assertDatabaseHas('invoices', ['id' => $invoice, 'customer_id' => $customer->id]);
        $this->get(route('print-bills.index', ['order' => $order]))->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertInertia(fn (AssertableInertia $page) => $page->component('PrintBills')
                ->where('orders.data.0.money', ['state' => 'due', 'due' => '10.00'])->where('orders.data.0.pages', 6)
                ->where('bill.invoice.customer', 'করিম')->where('bill.invoice.url', route('invoices.show', $invoice)));

        $receive = route('print-bills.receive', $order);
        $more = ['from' => 'bills', 'payment_key' => Str::uuid()->toString(), 'received' => '১১', 'method' => 'cash', 'reference' => '', 'give' => false];
        $this->post($receive, $more)->assertSessionHasErrors('amount');
        $more['received'] = '১০';
        $this->post($receive, $more)->assertSessionHasNoErrors();
        $this->post($receive, $more)->assertSessionHasNoErrors();
        $this->assertSame(2, DB::table('payments')->where('invoice_id', $invoice)->count());
        $this->get(route('print-bills.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('orders.data', []));

        // The same customer's next order goes to the same record.
        $next = $this->printedOrder($counter, $owner, $branch);
        $this->as($cashier, $branch)->post(route('print-bills.post', $next), $this->bill(['received' => '0', 'give' => false, 'save_customer' => true]))
            ->assertSessionHasNoErrors();
        $this->assertDatabaseCount('customers', 1);
        $this->assertSame('ready', DB::table('queue_tokens')->where('id', $next)->value('state'));
        $this->as($owner, $branch)->get(route('orders.index', ['tab' => 'due']))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('tab', 'due')->where('tabs.3.key', 'due')->where('tabs.3.count', 1)
            ->where('orders.data.0.money', ['state' => 'due', 'due' => '15.00']));
    }

    public function test_one_press_makes_one_bill_and_one_receipt(): void
    {
        [$owner, $tenant, $branch] = $this->shop('bill-once', self::MODULES);
        $counter = $this->printCounter($owner, $tenant, $branch);
        $order = $this->printedOrder($counter, $owner, $branch);
        $this->as($owner, $branch);
        $bill = $this->bill();
        $this->post(route('print-bills.post', $order), $bill)->assertSessionHasNoErrors();
        $this->post(route('print-bills.post', $order), $bill)->assertSessionHasNoErrors();
        $this->assertDatabaseCount('invoices', 1);
        $this->assertDatabaseCount('payments', 1);
        $this->post(route('print-bills.post', $order), $this->bill())->assertSessionHasErrors(['bill' => __('orders.billed', [], 'bn')]);

        // A voided bill leaves the order to be billed again, but not by a page left open from before.
        $other = $this->printedOrder($counter, $owner, $branch);
        $this->as($owner, $branch);
        $first = $this->bill(['received' => '0', 'give' => false]);
        $this->post(route('print-bills.post', $other), $first)->assertSessionHasNoErrors();
        $void = DB::table('queue_tokens')->where('id', $other)->value('invoice_id');
        $this->post(route('invoices.void.post', $void), ['reason' => 'ভুল দাম'])->assertSessionHasNoErrors();
        $this->get(route('orders.index', ['tab' => 'due', 'order' => $other]))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('orders.data.0.money.state', 'unbilled')->where('order.bill.invoice', null));
        $this->post(route('print-bills.post', $other), $first)->assertSessionHasErrors(['bill' => __('orders.stale', [], 'bn')]);
        $this->post(route('print-bills.post', $other), $this->bill())->assertSessionHasNoErrors();
        $this->assertNotEquals($void, DB::table('queue_tokens')->where('id', $other)->value('invoice_id'));
    }

    public function test_printing_again_after_the_bill_is_shown_beside_the_money(): void
    {
        [$owner, $tenant, $branch] = $this->shop('bill-more', self::MODULES);
        $counter = $this->printCounter($owner, $tenant, $branch);
        $order = $this->printedOrder($counter, $owner, $branch);
        $this->travel(1)->minutes();
        $this->as($owner, $branch)->post(route('print-bills.post', $order), $this->bill(['give' => false]))->assertSessionHasNoErrors();
        $page = route('orders.index', ['tab' => 'open', 'order' => $order]);
        $this->get($page)->assertInertia(fn (AssertableInertia $inertia) => $inertia
            ->where('order.bill.printedAfterBill', false)->missing('orders.data.0.money.more'));

        $this->travel(1)->minutes();
        $job = DB::table('print_jobs')->where('queue_token_id', $order)->value('id');
        $this->post(route('orders.printed', $order), ['sides' => 1, 'paper' => 'A4',
            'jobs' => [['id' => $job, 'colour' => false, 'copies' => 10, 'range' => null, 'pages' => 2]]])->assertSessionHasNoErrors();

        $this->get($page)->assertInertia(fn (AssertableInertia $inertia) => $inertia
            ->where('order.bill.printedAfterBill', true)->where('orders.data.0.money.state', 'paid')->where('orders.data.0.money.more', true));
    }

    public function test_a_bill_is_refused_whole_when_anything_about_it_is_wrong(): void
    {
        [$owner, $tenant, $branch] = $this->shop('bill-wrong', self::MODULES);
        $counter = $this->printCounter($owner, $tenant, $branch);
        $this->becomeGuest();
        $this->send($counter);
        $waiting = (int) DB::table('queue_tokens')->value('id');
        $this->as($owner, $branch)->post(route('print-bills.post', $waiting), $this->bill())
            ->assertSessionHasErrors(['bill' => __('orders.bill_after_print', [], 'bn')]);
        $this->post(route('print-bills.receive', $waiting), $this->bill())->assertSessionHasErrors('bill');

        $order = $this->printedOrder($counter, $owner, $branch);
        $this->as($owner, $branch);
        $line = ['kind' => 'A4_bw', 'quantity' => '6', 'price' => '2.50'];
        foreach ([
            'items' => ['items' => []],
            'items.0.quantity' => ['items' => [[...$line, 'quantity' => '0']]],
            'items.0.price' => ['items' => [[...$line, 'price' => '-1']]],
            'items.0.kind' => ['items' => [[...$line, 'kind' => 'A5_bw']]],
            'items.0.label' => ['items' => [['quantity' => '1', 'price' => '5']]],
            'items.1.kind' => ['items' => [$line, $line]],
            'reference' => ['method' => 'bkash'],
            'received' => ['received' => ''],
        ] as $field => $change) {
            $this->post(route('print-bills.post', $order), $this->bill($change))->assertSessionHasErrors($field);
        }
        // More money than the bill, or a service that is not the shop's: no bill is left behind either.
        $this->post(route('print-bills.post', $order), $this->bill(['received' => '16']))->assertSessionHasErrors('amount');
        $this->post(route('print-bills.post', $order), $this->bill(['items' => [['service_id' => 999, 'quantity' => '1', 'price' => '5']]]))
            ->assertSessionHasErrors(['items' => __('orders.service_unavailable', [], 'bn')]);
        $this->assertDatabaseCount('invoices', 0);
        $this->assertDatabaseCount('payments', 0);
        $this->assertSame('ready', DB::table('queue_tokens')->where('id', $order)->value('state'));

        $this->post(route('print-bills.post', $order), $this->bill(['method' => 'bkash', 'reference' => 'ab12cd']))->assertSessionHasNoErrors();
        $this->assertDatabaseHas('payments', ['method' => 'bkash', 'external_ref' => 'AB12CD']);
    }

    public function test_prints_are_not_given_unpaid_without_saying_so(): void
    {
        [$owner, $tenant, $branch] = $this->shop('bill-unpaid', self::MODULES);
        $counter = $this->printCounter($owner, $tenant, $branch);
        $order = $this->printedOrder($counter, $owner, $branch);
        $this->as($this->member($tenant, $branch, 'operator'), $branch);

        $this->post(route('orders.done', $order))->assertSessionHasErrors(['order' => __('orders.unpaid', [], 'bn')]);
        $this->assertSame('ready', DB::table('queue_tokens')->where('id', $order)->value('state'));
        $this->post(route('orders.done', $order), ['unpaid_ok' => true])->assertSessionHasNoErrors();
        $this->assertSame('done', DB::table('queue_tokens')->where('id', $order)->value('state'));
        $changes = DB::table('audit_logs')->where('event_code', 'print.order_done')->value('changes');
        $this->assertSame('unbilled', json_decode($changes, true)['owed']);
        // It is still owed after it has been handed over.
        $this->get(route('orders.index', ['tab' => 'due']))->assertInertia(fn (AssertableInertia $page) => $page->has('orders.data', 1));
    }

    public function test_the_order_of_a_customer_who_did_not_come_is_closed_and_can_be_opened_again(): void
    {
        [$owner, $tenant, $branch] = $this->shop('bill-closed', self::MODULES);
        $counter = $this->printCounter($owner, $tenant, $branch);
        $order = $this->printedOrder($counter, $owner, $branch);
        $operator = $this->member($tenant, $branch, 'operator');
        $this->as($operator, $branch);
        $state = fn (): string => DB::table('queue_tokens')->where('id', $order)->value('state');

        $this->post(route('orders.close', $order))->assertSessionHasNoErrors();
        $this->assertSame('unclaimed', $state());
        $this->assertDatabaseHas('audit_logs', ['event_code' => 'print.order_closed', 'user_id' => $operator->id]);
        $this->get(route('orders.index', ['tab' => 'due']))->assertInertia(fn (AssertableInertia $page) => $page->where('orders.data', []));
        $this->get(route('orders.index', ['tab' => 'done']))->assertInertia(fn (AssertableInertia $page) => $page->where('orders.data.0.state', 'unclaimed'));
        $this->post(route('print-bills.post', $order), $this->bill())->assertSessionHasErrors(['bill' => __('orders.closed', [], 'bn')]);
        $this->post(route('orders.done', $order), ['unpaid_ok' => true])->assertSessionHasErrors('order');

        $this->post(route('orders.reopen', $order))->assertSessionHasNoErrors();
        $this->assertSame('ready', $state());
        $this->post(route('print-bills.post', $order), $this->bill(['give' => false]))->assertSessionHasNoErrors();
        $this->post(route('orders.close', $order))->assertSessionHasErrors(['order' => __('orders.cannot_close', [], 'bn')]);
        $this->assertSame('ready', $state());
    }

    public function test_bills_are_kept_to_their_own_shop_and_branch(): void
    {
        [$owner, $tenant, $branch] = $this->shop('bill-own', self::MODULES);
        $second = $this->branch($tenant, 'b2');
        $counter = $this->printCounter($owner, $tenant, $branch);
        $order = $this->printedOrder($counter, $owner, $branch);
        [$stranger, , $elsewhere] = $this->shop('bill-other', self::MODULES);

        foreach ([[$this->member($tenant, $second, 'cashier'), $second], [$stranger, $elsewhere]] as [$user, $at]) {
            $this->as($user, $at);
            $this->post(route('print-bills.post', $order), $this->bill())->assertNotFound();
            $this->post(route('print-bills.receive', $order), $this->bill())->assertNotFound();
            $this->get(route('print-bills.index', ['order' => $order]))->assertNotFound();
            $this->get(route('print-bills.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('orders.data', []));
        }
        $this->assertDatabaseCount('invoices', 0);

        $this->becomeGuest();
        $this->post(route('print-bills.post', $order), $this->bill())->assertRedirect(route('login'));
    }

    public function test_a_shop_without_sales_hands_prints_over_without_bills(): void
    {
        [$owner, $tenant, $branch] = $this->shop('bill-none');
        $counter = $this->printCounter($owner, $tenant, $branch);
        $order = $this->printedOrder($counter, $owner, $branch);
        $this->as($owner, $branch);

        $this->get(route('orders.index', ['tab' => 'due', 'order' => $order]))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('tab', 'open')->has('tabs', 4)->where('prices', null)->where('order.bill', null)->where('orders.data.0.money', null));
        $this->get(route('print-bills.index'))->assertForbidden();
        $this->post(route('print-bills.post', $order), $this->bill())->assertForbidden();
        $this->post(route('orders.close', $order))->assertForbidden();
        $this->post(route('orders.done', $order))->assertSessionHasNoErrors();
        $this->assertSame('done', DB::table('queue_tokens')->value('state'));
    }

    public function test_the_menu_leads_those_who_only_take_money_to_the_dues(): void
    {
        [$owner, $tenant, $branch] = $this->shop('bill-menu', self::MODULES);

        foreach (['cashier' => route('print-bills.index'), 'accountant' => route('print-bills.index'), 'operator' => null] as $role => $url) {
            $this->as($this->member($tenant, $branch, $role), $branch)->get(route('dashboard'))
                ->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.printDues', $url));
        }
        $this->as($owner, $branch)->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.printDues', null));
    }

    public function test_the_due_list_asks_the_same_number_of_questions_for_one_order_as_for_many(): void
    {
        [$owner, $tenant, $branch] = $this->shop('bill-queries', self::MODULES);
        $counter = $this->printCounter($owner, $tenant, $branch);
        $count = function () use ($owner, $branch): int {
            $this->as($owner, $branch);
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->get(route('print-bills.index'))->assertOk();
            $this->get(route('orders.index', ['tab' => 'due']))->assertOk();
            DB::disableQueryLog();

            return collect(DB::getQueryLog())->filter(fn (array $query): bool => preg_match('/queue_tokens|print_jobs|invoices|payments/', $query['query']) === 1)->count();
        };

        $this->printedOrder($counter, $owner, $branch);
        $one = $count();
        foreach (range(1, 4) as $number) {
            $order = $this->printedOrder($counter, $owner, $branch);
            if ($number % 2 === 0) {
                $this->as($owner, $branch)->post(route('print-bills.post', $order), $this->bill(['received' => '1', 'give' => false]))->assertSessionHasNoErrors();
            }
        }

        $this->assertSame($one, $count());
    }

    public function test_the_migration_is_not_rolled_back_while_an_order_has_a_bill(): void
    {
        [$owner, $tenant, $branch] = $this->shop('bill-rollback', self::MODULES);
        $counter = $this->printCounter($owner, $tenant, $branch);
        $order = $this->printedOrder($counter, $owner, $branch);
        $this->as($owner, $branch)->post(route('print-bills.post', $order), $this->bill())->assertSessionHasNoErrors();
        $migration = require database_path('migrations/2026_12_28_204259_add_invoice_to_queue_tokens_table.php');

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('Print orders have bills.');
        $migration->down();
    }

    private function as(User $user, int $branch): static
    {
        // Signing in anew, so that nothing of the last person's session is left.
        $this->becomeGuest();

        return $this->actingAs($user)->withSession(['workspace_branch' => $branch]);
    }

    /**
     * A customer's order whose files have all been printed; by default one document of two pages, three copies.
     *
     * @param  array{id: int, url: string, code: string}  $counter
     * @param  list<array{pages: int, copies: int, colour?: bool}>  $files
     */
    private function printedOrder(array $counter, User $owner, int $branch, array $files = [['pages' => 2, 'copies' => 3]]): int
    {
        $this->becomeGuest();
        $this->send($counter, array_map(fn (): mixed => $this->pdf(), $files), ['customer_mobile' => '01712345678'])->assertSessionHasNoErrors();
        $order = (int) DB::table('queue_tokens')->max('id');
        $jobs = DB::table('print_jobs')->where('queue_token_id', $order)->orderBy('id')->pluck('id')->all();
        $this->as($owner, $branch)->post(route('orders.printed', $order), [
            'sides' => 1, 'paper' => 'A4',
            'jobs' => array_map(fn (int $job, array $file): array => [
                'id' => $job, 'colour' => $file['colour'] ?? false, 'copies' => $file['copies'], 'range' => null, 'pages' => $file['pages'],
            ], $jobs, $files),
        ])->assertSessionHasNoErrors();
        $this->becomeGuest();

        return $order;
    }

    /**
     * Six pages at 2.50, paid in cash and handed over.
     *
     * @param  array<string, mixed>  $change
     * @return array<string, mixed>
     */
    private function bill(array $change = []): array
    {
        return [
            'from' => 'bills', 'submission' => Str::uuid()->toString(), 'payment_key' => Str::uuid()->toString(),
            'items' => [['kind' => 'A4_bw', 'quantity' => '6', 'price' => '2.50']],
            'received' => '15.00', 'method' => 'cash', 'reference' => '', 'give' => true, 'save_customer' => false, ...$change,
        ];
    }
}
