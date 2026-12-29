<?php

namespace Tests\Feature;

use App\Models\User;
use App\PrintCost;
use App\TenantRoles;
use Brick\Math\BigDecimal;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use InvalidArgumentException;
use Tests\TestCase;

/** FR-23-01 to 23-12. */
class PrintCostTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_the_price_follows_each_step_of_the_calculation(): void
    {
        $rules = $this->rules();

        $plain = PrintCost::calculate($rules, $this->job());
        $this->assertSame(['sides' => 30, 'sheets' => 30, 'subtotal' => '105.00', 'discount' => '0.00', 'minimum_adjustment' => '0.00', 'urgent' => '0.00', 'total' => '105.00'],
            array_intersect_key($plain, array_flip(['sides', 'sheets', 'subtotal', 'discount', 'minimum_adjustment', 'urgent', 'total'])));
        $this->assertSame([['print', 30, '2.00', '60.00'], ['paper', 30, '1.50', '45.00']], array_map(fn (array $line): array => [$line['key'], $line['quantity'], $line['rate'], $line['amount']], $plain['lines']));

        $duplex = PrintCost::calculate($rules, $this->job(['gsm' => 70, 'duplex' => true, 'pages' => 11, 'copies' => 2]));
        $this->assertSame([22, 12, '44.00'], [$duplex['sides'], $duplex['sheets'], $duplex['total']], 'two pages share a sheet and an odd last page still takes one');

        $minimum = PrintCost::calculate($rules, $this->job(['gsm' => 70, 'pages' => 1, 'copies' => 1]));
        $this->assertSame(['2.00', '28.00', '30.00'], [$minimum['subtotal'], $minimum['minimum_adjustment'], $minimum['total']]);

        $full = PrintCost::calculate($rules, $this->job(['color' => 'color', 'duplex' => true, 'pages' => 4, 'copies' => 5, 'lamination' => 'matt', 'binding' => 'b1', 'urgent' => true]));
        $this->assertSame(['print' => '200.00', 'paper' => '15.00', 'lamination' => '200.00', 'binding' => '200.00'], array_column($full['lines'], 'amount', 'key'));
        $this->assertSame(['615.00', '163.75', '778.75'], [$full['subtotal'], $full['urgent'], $full['total']], '25% of 615.00 is 153.75, and the flat 10.00 is added');
        $this->assertSame(['স্পাইরাল', 'Spiral'], [$full['lines'][3]['name_bn'], $full['lines'][3]['name_en']]);
    }

    public function test_the_highest_discount_tier_applies_and_amounts_round_in_the_right_direction(): void
    {
        $rules = $this->rules();
        $below = PrintCost::calculate($rules, $this->job(['gsm' => 70, 'pages' => 499, 'copies' => 1]));
        $first = PrintCost::calculate($rules, $this->job(['gsm' => 70, 'pages' => 100, 'copies' => 5]));
        $second = PrintCost::calculate($rules, $this->job(['gsm' => 70, 'pages' => 100, 'copies' => 20]));
        $this->assertSame(['0.00', '998.00'], [$below['discount'], $below['total']]);
        $this->assertSame(['5.00', '50.00', '950.00'], [$first['discount_percent'], $first['discount'], $first['total']]);
        $this->assertSame(['10.00', '400.00', '3600.00'], [$second['discount_percent'], $second['discount'], $second['total']]);

        $odd = [...$rules, 'sizes' => ['A4' => [...$rules['sizes']['A4'], 'bw' => '0.37']], 'minimum' => '0.00'];
        $down = PrintCost::calculate($odd, $this->job(['gsm' => 70, 'pages' => 3, 'copies' => 167]));
        $this->assertSame(['185.37', '9.26', '176.11'], [$down['subtotal'], $down['discount'], $down['total']], '5% of 185.37 is 9.2685 and the discount drops the rest');

        $half = [...$rules, 'discounts' => [], 'minimum' => '0.00', 'urgent' => ['percent' => '12.50', 'flat' => '0.00'], 'sizes' => ['A4' => [...$rules['sizes']['A4'], 'bw' => '11.11']]];
        $urgent = PrintCost::calculate($half, $this->job(['gsm' => 70, 'pages' => 3, 'copies' => 1, 'urgent' => true]));
        $this->assertSame(['33.33', '4.17', '37.50'], [$urgent['subtotal'], $urgent['urgent'], $urgent['total']], '12.5% of 33.33 is 4.16625 and the surcharge rounds half up');
    }

    public function test_the_largest_job_stays_exact(): void
    {
        $rules = $this->rules();
        $rules['discounts'] = [];
        $rules['sizes']['A4'] = ['bw' => '999999.99', 'color' => null, 'papers' => [['gsm' => 70, 'price' => '999999.99']], 'lamination' => ['matt' => '999999.99', 'gloss' => null]];
        $rules['binding'] = [['code' => 'b1', 'name_bn' => 'বাঁধাই', 'name_en' => null, 'price' => '999999.99']];
        $job = $this->job(['gsm' => 70, 'pages' => PrintCost::MAX_PAGES, 'copies' => PrintCost::MAX_COPIES, 'lamination' => 'matt', 'binding' => 'b1']);

        $result = PrintCost::calculate($rules, $job);

        $this->assertSame(100000000, $result['sides']);
        $this->assertSame((string) BigDecimal::of('999999.99')->multipliedBy(300010000)->toScale(2), $result['total']);
        $this->assertLessThan(16, strlen(explode('.', $result['total'])[0]), 'the biggest total fits the money column with room to spare');
    }

    public function test_a_job_the_rate_card_does_not_offer_is_named_field_by_field(): void
    {
        $rules = $this->rules();
        $bad = $this->job(['size' => 'A3', 'color' => 'color', 'gsm' => 90, 'lamination' => 'gloss', 'binding' => 'b9']);

        $this->assertSame(['color', 'gsm', 'lamination', 'binding'], array_keys(PrintCost::unavailable($rules, $bad)));
        $this->assertSame(['size'], array_keys(PrintCost::unavailable($rules, $this->job(['size' => 'A0']))));
        $this->assertSame([], PrintCost::unavailable($rules, $this->job()));
        $this->expectException(InvalidArgumentException::class);
        PrintCost::calculate($rules, $bad);
    }

    public function test_prices_are_saved_as_versions_and_checked(): void
    {
        [, $tenant] = $this->shop('print-rates', ['M23']);
        $this->get(route('print.rates'))->assertInertia(fn (AssertableInertia $page) => $page->component('PrintRates')->where('version', 0)->where('rules', null)
            ->where('limits.sizes', PrintCost::SIZES)->where('nav.rates', route('print.rates')));

        $this->put(route('print.rates.save'), $this->payload())->assertSessionHasNoErrors()->assertRedirect(route('print.cost'));
        $stored = json_decode(DB::table('print_rate_cards')->where('tenant_id', $tenant)->where('version', 1)->value('rules'), true);
        $this->assertEquals([
            'sizes' => ['A4' => ['bw' => '2.00', 'color' => '10.00', 'papers' => [['gsm' => 70, 'price' => '0.00'], ['gsm' => 100, 'price' => '1.50']], 'lamination' => ['matt' => '20.00', 'gloss' => null]]],
            'binding' => [['code' => 'b1', 'name_bn' => 'স্পাইরাল', 'name_en' => 'Spiral', 'price' => '40.00']],
            'discounts' => [['min_sides' => 500, 'percent' => '5.00'], ['min_sides' => 2000, 'percent' => '10.00']],
            'minimum' => '30.00', 'urgent' => ['percent' => '25.00', 'flat' => '10.00'],
        ], $stored, 'weights are sorted, amounts have two decimals and bindings get a code');

        $this->put(route('print.rates.save'), [...$this->payload(), 'version' => 1])->assertSessionHasNoErrors();
        $this->assertSame(1, DB::table('print_rate_cards')->count(), 'saving the same prices again adds no version');
        $this->put(route('print.rates.save'), [...$this->payload(['minimum' => '৪০']), 'version' => 1])->assertSessionHasNoErrors();
        $this->assertSame([1, 2], DB::table('print_rate_cards')->orderBy('version')->pluck('version')->map(fn ($version): int => (int) $version)->all());
        $this->assertSame('40.00', json_decode(DB::table('print_rate_cards')->where('version', 2)->value('rules'), true)['minimum'], 'Bangla digits count');
        $this->assertSame('30.00', json_decode(DB::table('print_rate_cards')->where('version', 1)->value('rules'), true)['minimum'], 'an old version never changes');
        $this->put(route('print.rates.save'), [...$this->payload(['minimum' => '50']), 'version' => 1])->assertSessionHasErrors('rates');
        $this->assertSame(2, DB::table('print_rate_cards')->count());
        $this->assertSame(['print_rates.saved', 'print_rates.saved'], DB::table('audit_logs')->where('subject_type', 'print_rate_card')->orderBy('id')->pluck('event_code')->all());

        $size = $this->payload()['sizes']['A4'];
        foreach ([
            'sizes.A4.bw' => ['sizes' => ['A4' => [...$size, 'bw' => '', 'color' => '']]],
            'sizes.A4.papers.0.gsm' => ['sizes' => ['A4' => [...$size, 'papers' => [['gsm' => '80', 'price' => '1'], ['gsm' => '80', 'price' => '2']]]]],
            'sizes.A4.papers.0.price' => ['sizes' => ['A4' => [...$size, 'papers' => [['gsm' => '80', 'price' => '1.234']]]]],
            'sizes' => ['sizes' => ['A9' => $size]],
            'discounts.1.percent' => ['discounts' => [['min_sides' => '500', 'percent' => '10'], ['min_sides' => '900', 'percent' => '5']]],
            'discounts.0.percent' => ['discounts' => [['min_sides' => '500', 'percent' => '95']]],
            'binding.0.name_bn' => ['binding' => [['name_bn' => '', 'name_en' => '', 'price' => '5']]],
            'urgent_percent' => ['urgent_percent' => '250'],
            'minimum' => ['minimum' => '-1'],
        ] as $field => $change) {
            $this->put(route('print.rates.save'), [...$this->payload($change), 'version' => 2])->assertSessionHasErrors($field);
        }
        $this->assertSame(2, DB::table('print_rate_cards')->count(), 'nothing invalid was saved');
    }

    public function test_the_calculator_prices_a_job_on_the_server(): void
    {
        $this->shop('print-calc', ['M23']);
        $this->get(route('print.cost'))->assertInertia(fn (AssertableInertia $page) => $page->component('PrintCost')->where('rates', null)->where('result', null));
        $this->put(route('print.rates.save'), $this->payload())->assertSessionHasNoErrors();
        $job = ['size' => 'A4', 'gsm' => '100', 'color' => 'bw', 'duplex' => '0', 'lamination' => 'none', 'pages' => '১০', 'copies' => '3', 'urgent' => '0'];

        $this->get(route('print.cost'))->assertInertia(fn (AssertableInertia $page) => $page->where('rates.version', 1)->where('result', null)->has('submission')
            ->where('rates.sizes.A4.papers.1.gsm', 100));
        $this->get(route('print.cost', $job))->assertInertia(fn (AssertableInertia $page) => $page->where('result.total', '105.00')->where('input.pages', 10)
            ->where('input.binding', null)->where('problems', []));
        $this->get(route('print.cost', [...$job, 'binding' => 'b1', 'urgent' => '1', 'lamination' => 'matt', 'duplex' => '1']))
            ->assertInertia(fn (AssertableInertia $page) => $page->where('result.total', '638.13')->where('result.urgent', '135.63')->where('result.sheets', 15));
        $this->get(route('print.cost', [...$job, 'color' => 'color', 'gsm' => '90']))->assertInertia(fn (AssertableInertia $page) => $page->where('result', null)
            ->where('problems.gsm', __('print_cost.not_offered.gsm', [], 'bn')));
        $this->get(route('print.cost', [...$job, 'pages' => '0', 'copies' => '20000', 'size' => 'A0']))->assertInertia(fn (AssertableInertia $page) => $page->where('result', null)
            ->has('problems.pages')->has('problems.copies')->has('problems.size'));
        $this->assertSame(0, DB::table('quotes')->count(), 'calculating saves nothing');
    }

    public function test_a_quote_keeps_its_breakdown_when_the_prices_change(): void
    {
        [, $tenant, $branch] = $this->shop('print-quote', ['M23']);
        $this->put(route('print.rates.save'), $this->payload())->assertSessionHasNoErrors();
        $first = $this->quote(['submission' => (string) Str::uuid(), 'note' => 'Thesis for Rahim']);

        $this->post(route('print.quotes.store'), $first)->assertSessionHasNoErrors()->assertRedirect(route('print.quotes'));
        $quote = DB::table('quotes')->first();
        $this->assertSame([$tenant, $branch, '105.00', 'issued', 1, 'Thesis for Rahim'], [(int) $quote->tenant_id, (int) $quote->branch_id, $quote->total, $quote->state, (int) $quote->version, $quote->note]);
        $this->assertStringStartsWith('Q-', $quote->quote_no);
        $snapshot = json_decode($quote->totals_snapshot, true);
        $this->assertSame([1, '105.00', 100, 10, 3], [$snapshot['rate_version'], $snapshot['total'], $snapshot['input']['gsm'], $snapshot['input']['pages'], $snapshot['input']['copies']]);

        $this->post(route('print.quotes.store'), $first)->assertSessionHasNoErrors();
        $this->assertSame(1, DB::table('quotes')->count(), 'sending the same request twice saves one quote');

        $this->put(route('print.rates.save'), [...$this->payload(), 'version' => 1, 'sizes' => ['A4' => [...$this->payload()['sizes']['A4'], 'bw' => '3']]])->assertSessionHasNoErrors();
        $this->post(route('print.quotes.store'), $this->quote(['submission' => (string) Str::uuid(), 'rate_version' => 1]))->assertSessionHasErrors('quote');
        $this->post(route('print.quotes.store'), $this->quote(['submission' => (string) Str::uuid(), 'rate_version' => 2]))->assertSessionHasErrors('quote');
        $this->assertSame(1, DB::table('quotes')->count(), 'a price that changed after it was shown is not saved');
        $this->post(route('print.quotes.store'), $this->quote(['submission' => (string) Str::uuid(), 'rate_version' => 2, 'expected_total' => '135.00']))->assertSessionHasNoErrors();

        $this->assertSame(['105.00', '135.00'], DB::table('quotes')->orderBy('id')->pluck('total')->all());
        $this->assertSame('2.00', json_decode(DB::table('quotes')->orderBy('id')->value('totals_snapshot'), true)['lines'][0]['rate'], 'the first quote still shows the price it was given');
        $this->assertSame(['quote.created', 'quote.created'], DB::table('audit_logs')->where('subject_type', 'quote')->orderBy('id')->pluck('event_code')->all());
        $this->post(route('print.quotes.store'), $this->quote(['submission' => (string) Str::uuid(), 'rate_version' => 2, 'expected_total' => '135.00', 'size' => 'A3']))->assertSessionHasErrors('size');
        $this->post(route('print.quotes.store'), $this->quote(['submission' => 'nope']))->assertSessionHasErrors('submission');

        $this->get(route('print.quotes'))->assertInertia(fn (AssertableInertia $page) => $page->component('PrintQuotes')->has('quotes.data', 2)
            ->where('quotes.data.0.total', '135.00')->where('quotes.data.1.snapshot.lines.0.amount', '60.00')->where('quotes.data.1.note', 'Thesis for Rahim')
            ->where('quotes.data.0.created', fn (string $created): bool => str_ends_with($created, '+00:00')));
    }

    public function test_a_saved_quote_has_its_own_page_and_opens_a_job_with_a_note(): void
    {
        [, $tenant, $branch] = $this->shop('print-page', ['M23', 'M12']);
        $this->put(route('print.rates.save'), $this->payload())->assertSessionHasNoErrors();
        $this->post(route('print.quotes.store'), $this->quote(['note' => 'Thesis']))->assertSessionHasNoErrors();
        $quote = DB::table('quotes')->first();
        $show = route('print.quotes.show', $quote->id);
        $job = route('jobs.create', ['quote' => $quote->id]);

        $this->get(route('print.quotes'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('quotes.data.0.url', $show)->where('quotes.data.0.jobUrl', $job));
        $this->get($show)->assertOk()->assertHeader('Referrer-Policy', 'no-referrer')->assertInertia(fn (AssertableInertia $page) => $page
            ->component('PrintQuote')->where('quote.number', $quote->quote_no)->where('quote.total', '105.00')->where('quote.note', 'Thesis')
            ->where('quote.snapshot.lines.0.amount', '60.00')->where('quote.jobUrl', $job)->has('letterhead.phone'));
        $notes = __('jobs.from_quote', ['number' => $quote->quote_no, 'total' => '105.00', 'size' => 'A4', 'gsm' => 100, 'pages' => 10, 'copies' => 3], 'bn');
        $this->get($job)->assertInertia(fn (AssertableInertia $page) => $page->where('start', ['kind' => 'quote', 'notes' => $notes]));
        $this->assertStringContainsString($quote->quote_no, $notes);
        $this->assertDatabaseCount('service_jobs', 0);

        $other = DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $other])->get($show)->assertNotFound();
        $this->get($job)->assertInertia(fn (AssertableInertia $page) => $page->where('start', null));
        [, , $elsewhere] = $this->shop('print-page-other', ['M23', 'M12']);
        $this->withSession(['workspace_branch' => $elsewhere])->get($show)->assertNotFound();
        $this->get($job)->assertInertia(fn (AssertableInertia $page) => $page->where('start', null));
    }

    public function test_the_modules_roles_and_branch_decide_who_can_use_it(): void
    {
        [$owner, $tenant, $branch] = $this->shop('print-access', ['M23']);
        $this->put(route('print.rates.save'), $this->payload())->assertSessionHasNoErrors();
        $roles = [];
        foreach (['manager', 'operator', 'cashier', 'accountant'] as $role) {
            $roles[$role] = $this->staff($tenant, $branch, $role);
        }

        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.printCost', route('print.cost'))
            ->where('shopMenu.urls.printQuotes', route('print.quotes'))->where('shopMenu.urls.printPrices', route('print.rates')));
        $version = 1;
        foreach (['manager' => true, 'operator' => false, 'cashier' => false, 'accountant' => null] as $role => $prices) {
            $this->actingAs($roles[$role])->withSession(['workspace_branch' => $branch]);
            $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.printCost', $prices === null ? null : route('print.cost'))
                ->where('shopMenu.urls.printPrices', $prices ? route('print.rates') : null));
            if ($prices === null) {
                foreach ([route('print.cost'), route('print.quotes'), route('print.rates')] as $url) {
                    $this->get($url)->assertForbidden();
                }
                $this->post(route('print.quotes.store'), $this->quote())->assertForbidden();

                continue;
            }
            $this->get(route('print.cost'))->assertOk();
            $this->get(route('print.quotes'))->assertOk();
            $this->post(route('print.quotes.store'), $this->quote(['submission' => (string) Str::uuid(), 'rate_version' => (int) DB::table('print_rate_cards')->max('version')]))->assertSessionHasNoErrors();
            $this->get(route('print.rates'))->assertStatus($prices ? 200 : 403);
            $this->put(route('print.rates.save'), [...$this->payload(['minimum' => '45']), 'version' => $version])->assertStatus($prices ? 302 : 403);
        }
        $this->assertSame(2, DB::table('print_rate_cards')->count(), 'only the manager changed the prices');
        $this->assertSame(3, DB::table('quotes')->count());

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M14']])]);
        foreach ([route('print.cost'), route('print.quotes'), route('print.rates')] as $url) {
            $this->get($url)->assertForbidden();
        }
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.printCost', null)->where('shopMenu.urls.printPrices', null));
    }

    public function test_a_role_in_another_shop_a_missing_branch_and_a_suspended_person_are_kept_out(): void
    {
        [, $tenant, $branch] = $this->shop('print-one', ['M23']);
        $user = $this->staff($tenant, $branch, 'cashier');
        [, $other, $otherBranch] = $this->shop('print-two', ['M23']);
        $this->staff($other, $otherBranch, 'accountant', $user);
        $this->flushSession();

        $this->actingAs($user)->get(route('print.cost'))->assertRedirect(route('dashboard'));
        $this->withSession(['workspace_branch' => $branch])->get(route('print.cost'))->assertOk();
        $this->withSession(['workspace_branch' => $otherBranch])->get(route('print.cost'))->assertForbidden();
        DB::table('memberships')->where('tenant_id', $tenant)->where('user_id', $user->id)->update(['status' => 'suspended']);
        $this->withSession(['workspace_branch' => $branch])->get(route('print.cost'))->assertNotFound();
    }

    public function test_quotes_are_listed_for_their_own_branch_in_a_flat_number_of_queries(): void
    {
        [, , $branch] = $this->shop('print-list', ['M23']);
        $this->put(route('print.rates.save'), $this->payload())->assertSessionHasNoErrors();
        $this->post(route('print.quotes.store'), $this->quote(['submission' => (string) Str::uuid()]))->assertSessionHasNoErrors();

        $count = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->get(route('print.quotes'))->assertOk();

            return count(DB::getQueryLog());
        };
        $few = $count();
        $source = (array) DB::table('quotes')->first();
        $second = (array) DB::table('branches')->where('id', $branch)->first();
        unset($second['id']);
        $otherBranch = DB::table('branches')->insertGetId([...$second, 'code' => 'second', 'name_bn' => 'দ্বিতীয়', 'name_en' => null]);
        unset($source['id']);
        foreach (range(1, 40) as $number) {
            DB::table('quotes')->insert([...$source, 'public_ref' => hash('sha256', (string) $number), 'quote_no' => 'Q-'.$number, 'branch_id' => $number % 2 === 0 ? $branch : $otherBranch]);
        }

        $this->get(route('print.quotes'))->assertInertia(fn (AssertableInertia $page) => $page->has('quotes.data', 21)->where('quotes.next_page_url', null));
        $this->assertSame($few, $count(), 'the number of queries does not grow with the number of quotes');
    }

    /** @return array<string, mixed> */
    private function rules(): array
    {
        return [
            'sizes' => [
                'A4' => ['bw' => '2.00', 'color' => '10.00', 'papers' => [['gsm' => 70, 'price' => '0.00'], ['gsm' => 100, 'price' => '1.50']], 'lamination' => ['matt' => '20.00', 'gloss' => null]],
                'A3' => ['bw' => '5.00', 'color' => null, 'papers' => [['gsm' => 80, 'price' => '1.00']], 'lamination' => ['matt' => null, 'gloss' => null]],
            ],
            'binding' => [['code' => 'b1', 'name_bn' => 'স্পাইরাল', 'name_en' => 'Spiral', 'price' => '40.00'], ['code' => 'b2', 'name_bn' => 'টেপ', 'name_en' => null, 'price' => '25.50']],
            'discounts' => [['min_sides' => 500, 'percent' => '5.00'], ['min_sides' => 2000, 'percent' => '10.00']],
            'minimum' => '30.00', 'urgent' => ['percent' => '25.00', 'flat' => '10.00'],
        ];
    }

    /** @return array<string, mixed> */
    private function job(array $changes = []): array
    {
        return [...['size' => 'A4', 'gsm' => 100, 'color' => 'bw', 'duplex' => false, 'lamination' => 'none', 'binding' => null, 'pages' => 10, 'copies' => 3, 'urgent' => false], ...$changes];
    }

    /** @return array<string, mixed> */
    private function payload(array $changes = []): array
    {
        return [...[
            'version' => 0,
            'sizes' => ['A4' => ['bw' => '2.00', 'color' => '10.00', 'papers' => [['gsm' => '100', 'price' => '1.50'], ['gsm' => '70', 'price' => '0.00']], 'lamination' => ['matt' => '20.00', 'gloss' => '']]],
            'binding' => [['name_bn' => 'স্পাইরাল', 'name_en' => 'Spiral', 'price' => '40.00']],
            'discounts' => [['min_sides' => '500', 'percent' => '5'], ['min_sides' => '2000', 'percent' => '10']],
            'minimum' => '30', 'urgent_percent' => '25', 'urgent_flat' => '10',
        ], ...$changes];
    }

    /** @return array<string, mixed> */
    private function quote(array $changes = []): array
    {
        return [...['size' => 'A4', 'gsm' => '100', 'color' => 'bw', 'duplex' => false, 'lamination' => 'none', 'binding' => null, 'pages' => '10', 'copies' => '3', 'urgent' => false,
            'submission' => '2b0f6bd4-4c0e-4b52-9d77-5b5a63f0c111', 'rate_version' => 1, 'expected_total' => '105.00', 'note' => null], ...$changes];
    }

    /** @return array{User, int, int} */
    private function shop(string $slug, array $modules): array
    {
        $owner = User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertSessionHasNoErrors();
        $tenant = DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = DB::table('branches')->where('tenant_id', $tenant)->value('id');
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00', 'term_days' => 30, 'branch_limit' => 2,
            'staff_limit' => 5, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(3),
            'terms_snapshot' => json_encode(['modules' => $modules]), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $branch]);

        return [$owner, $tenant, $branch];
    }

    private function staff(int $tenant, int $branch, string $role, ?User $user = null): User
    {
        $user ??= User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $user->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);

        return $user;
    }
}
