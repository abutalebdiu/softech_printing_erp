<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

/** The money that comes with a bill as it is made: what is received, and what becomes of the rest. */
class BillMoneyTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_the_rest_of_a_short_payment_is_given_as_a_discount_and_the_figures_still_add_up(): void
    {
        [$tenant, $branch] = $this->shop('bill-discount');
        $post = route('invoices.counter.post');
        // Three lines of 10.00, paid with 20: the discount of 10 does not divide evenly among them.
        $sale = $this->sale($branch, ['received' => '২০', 'rest' => 'discount', 'method' => 'cash'], 3);

        $this->post($post, $sale)->assertSessionHasNoErrors();

        $invoice = DB::table('invoices')->sole();
        $this->assertMoney('30.00', $invoice->subtotal);
        $this->assertMoney('10.00', $invoice->discount);
        $this->assertMoney('20.00', $invoice->total);
        $this->assertSame(['3.33', '3.33', '3.34'], DB::table('invoice_items')->orderBy('id')->pluck('discount')
            ->map(fn (mixed $share): string => number_format((float) $share, 2, '.', ''))->all());
        $this->assertMoney('20.00', DB::table('payments')->sole()->amount);
        $this->get(route('invoices.show', $invoice->id))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('total', '20.00')->where('discount', '10.00')->where('payment.due', '0.00')->where('payment.received', '20.00'));
        $this->get(route('reports.sales'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('totals.sales', '20.00')->where('totals.stillDue', '0.00')
            ->where('services', fn (mixed $services): bool => collect($services)->sum(fn (array $row): float => (float) $row['sales']) === 20.0));
    }

    public function test_the_rest_can_stay_due_and_nothing_is_discounted_when_no_money_came(): void
    {
        [, $branch] = $this->shop('bill-due-rest');
        $post = route('invoices.counter.post');

        $this->post($post, $this->sale($branch, ['received' => '4', 'rest' => 'due']))->assertSessionHasNoErrors();
        $this->post($post, $this->sale($branch, ['received' => '0', 'rest' => 'discount']))->assertSessionHasNoErrors();
        $this->post($post, $this->sale($branch, ['received' => '', 'rest' => 'discount']))->assertSessionHasNoErrors();
        // More than the bill is change in the hand, not money of the shop.
        $this->post($post, $this->sale($branch, ['received' => '50', 'rest' => 'discount']))->assertSessionHasNoErrors();

        $this->assertSame(['10.00/0.00', '10.00/0.00', '10.00/0.00', '10.00/0.00'], DB::table('invoices')->orderBy('id')->get(['total', 'discount'])
            ->map(fn (object $row): string => number_format((float) $row->total, 2).'/'.number_format((float) $row->discount, 2))->all());
        $this->assertSame(['4.00', '10.00'], DB::table('payments')->orderBy('id')->pluck('amount')
            ->map(fn (mixed $amount): string => number_format((float) $amount, 2))->all());
    }

    public function test_the_same_sale_sent_twice_is_one_bill_and_one_payment(): void
    {
        [, $branch] = $this->shop('bill-twice');
        $post = route('invoices.counter.post');
        $sale = $this->sale($branch, ['received' => '8', 'rest' => 'discount', 'method' => 'cash']);

        $this->post($post, $sale)->assertSessionHasNoErrors();
        $this->post($post, $sale)->assertSessionHasNoErrors()->assertRedirect(route('invoices.show', DB::table('invoices')->value('id')));
        foreach (['received' => '9', 'rest' => 'due'] as $field => $value) {
            $this->post($post, [...$sale, $field => $value])->assertSessionHasErrors('invoice');
        }

        $this->assertDatabaseCount('invoices', 1);
        $this->assertDatabaseCount('payments', 1);
    }

    public function test_a_bill_whose_money_cannot_be_recorded_is_not_made(): void
    {
        [, $branch] = $this->shop('bill-reference');
        $post = route('invoices.counter.post');
        $money = ['received' => '10', 'method' => 'bkash', 'reference' => 'abc123'];

        $this->post($post, $this->sale($branch, [...$money, 'reference' => '']))->assertSessionHasErrors('reference');
        $this->post($post, $this->sale($branch, $money))->assertSessionHasNoErrors();
        $this->assertDatabaseHas('payments', ['method' => 'bkash', 'external_ref' => 'ABC123']);
        $this->post($post, $this->sale($branch, $money))->assertSessionHasErrors('reference');

        $this->assertDatabaseCount('invoices', 1);
        $this->assertDatabaseCount('journal_entries', 2);
    }

    public function test_a_job_is_billed_with_its_money_and_a_price_changed_for_the_job(): void
    {
        [, $branch, $service] = $this->shop('bill-job');
        // The shop's price is 10; this customer was told 12.50.
        $this->post(route('jobs.store'), ['branch_id' => $branch, 'submission' => Str::uuid()->toString(), 'priority' => 'normal',
            'items' => [['service_id' => $service, 'quantity' => '2', 'quoted_price' => '১২.৫০']]])->assertSessionHasNoErrors();
        $job = DB::table('service_jobs')->value('id');
        $this->assertMoney('12.50', DB::table('job_items')->value('unit_price'));
        $this->assertMoney('10.00', DB::table('services')->where('id', $service)->value('base_price'));
        $this->get(route('invoices.preview', $job))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('total', '25.00')->where('discount', '0.00')->has('submission'));
        $bill = ['expected_total' => '25.00', 'submission' => Str::uuid()->toString(), 'received' => '20', 'rest' => 'discount', 'method' => 'cash'];

        $this->post(route('invoices.post', $job), $bill)->assertSessionHasNoErrors();
        $this->post(route('invoices.post', $job), $bill)->assertSessionHasNoErrors();

        $invoice = DB::table('invoices')->sole();
        $this->assertMoney('5.00', $invoice->discount);
        $this->assertMoney('20.00', $invoice->total);
        $this->assertDatabaseCount('payments', 1);
        // Another person's bill for the same job: their money is not dropped without a word.
        $this->post(route('invoices.post', $job), [...$bill, 'submission' => Str::uuid()->toString()])->assertSessionHasErrors('invoice');
        $this->assertDatabaseCount('payments', 1);
    }

    public function test_a_new_job_is_billed_as_it_is_saved_when_money_comes_with_it(): void
    {
        [, $branch, $service] = $this->shop('job-and-bill');
        $this->get(route('jobs.create'))->assertInertia(fn (AssertableInertia $page) => $page->where('billing', true));
        $job = fn (array $money): array => ['branch_id' => $branch, 'submission' => Str::uuid()->toString(), 'priority' => 'normal',
            'items' => [['service_id' => $service, 'quantity' => '3', 'quoted_price' => '10']], ...$money];

        // Nothing typed: only the job, as before.
        $this->post(route('jobs.store'), $job(['received' => '', 'rest' => 'discount', 'method' => 'cash']))
            ->assertSessionHasNoErrors()->assertRedirect(route('jobs.show', DB::table('service_jobs')->value('id')));
        $this->assertDatabaseCount('invoices', 0);

        $advance = $job(['received' => '১০', 'rest' => 'due', 'method' => 'cash', 'expected_total' => '30.00']);
        $this->post(route('jobs.store'), $advance)->assertSessionHasNoErrors();
        $invoice = DB::table('invoices')->sole();
        $this->assertMoney('30.00', $invoice->total);
        $this->assertMoney('10.00', DB::table('payments')->sole()->amount);
        // The same press sent twice makes nothing new.
        $this->post(route('jobs.store'), $advance)->assertSessionHasNoErrors()->assertRedirect(route('invoices.show', $invoice->id));
        $this->assertDatabaseCount('service_jobs', 2);
        $this->assertDatabaseCount('invoices', 1);
        $this->assertDatabaseCount('payments', 1);

        $this->post(route('jobs.store'), $job(['received' => '25', 'rest' => 'discount', 'method' => 'cash']))->assertSessionHasNoErrors();
        $this->assertMoney('25.00', DB::table('invoices')->orderByDesc('id')->value('total'));
        $this->assertMoney('5.00', DB::table('invoices')->orderByDesc('id')->value('discount'));
    }

    public function test_a_new_job_is_not_saved_when_its_money_cannot_be_recorded(): void
    {
        [$tenant, $branch, $service] = $this->shop('job-no-money');
        $job = fn (array $money): array => ['branch_id' => $branch, 'submission' => Str::uuid()->toString(), 'priority' => 'normal',
            'items' => [['service_id' => $service, 'quantity' => '1', 'quoted_price' => '10']], ...$money];

        $this->post(route('jobs.store'), $job(['received' => '10', 'method' => 'bkash', 'reference' => '']))->assertSessionHasErrors('reference');
        // A total other than the one on the screen is not billed unseen.
        $this->post(route('jobs.store'), $job(['received' => '10', 'expected_total' => '99.00']))->assertSessionHasErrors('invoice');
        // A plan without billing takes no money.
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M12']])]);
        $this->get(route('jobs.create'))->assertInertia(fn (AssertableInertia $page) => $page->where('billing', false));
        $this->post(route('jobs.store'), $job(['received' => '10']))->assertForbidden();

        $this->assertDatabaseCount('service_jobs', 0);
        $this->assertDatabaseCount('invoices', 0);
        $this->assertDatabaseCount('payments', 0);
    }

    private function assertMoney(string $expected, mixed $actual): void
    {
        $this->assertSame($expected, number_format((float) $actual, 2, '.', ''));
    }

    /**
     * A shop with one service at 10.00 a piece, with its owner signed in.
     *
     * @return array{int, int, int} tenant, branch and service
     */
    private function shop(string $slug): array
    {
        $owner = User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertSessionHasNoErrors();
        $tenant = (int) DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = (int) DB::table('branches')->where('tenant_id', $tenant)->value('id');
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00', 'term_days' => 30,
            'branch_limit' => 2, 'staff_limit' => 2, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(3),
            'terms_snapshot' => json_encode(['modules' => ['M12', 'M13', 'M14']]), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $category = DB::table('service_categories')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'PRINT', 'name_bn' => 'প্রিন্ট', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $service = DB::table('services')->insertGetId([
            'tenant_id' => $tenant, 'category_id' => $category, 'code' => 'COPY', 'name_bn' => 'ফটোকপি', 'name_en' => 'Photocopy',
            'unit' => 'item', 'base_price' => '10.00', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $branch]);

        return [$tenant, $branch, $service];
    }

    /**
     * A counter sale of typed lines at 10.00 each.
     *
     * @param  array<string, string>  $money
     * @return array<string, mixed>
     */
    private function sale(int $branch, array $money, int $lines = 1): array
    {
        return ['branch_id' => $branch, 'submission' => Str::uuid()->toString(), ...$money,
            'items' => array_map(fn (int $line): array => ['label' => 'লাইন '.$line, 'quantity' => '1', 'quoted_price' => '10'], range(1, $lines))];
    }
}
