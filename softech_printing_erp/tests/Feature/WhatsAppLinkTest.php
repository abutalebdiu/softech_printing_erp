<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class WhatsAppLinkTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_a_bill_can_be_sent_to_the_customers_saved_mobile_with_what_is_still_to_pay(): void
    {
        [, $tenant, $branch] = $this->shop('whatsapp-bill');
        $service = $this->service($tenant, '1250.00');
        $customer = $this->customer($tenant, 'Synthetic Rahim', '+8801700000011');
        $bill = $this->sale($branch, $service, $customer);
        $number = DB::table('invoices')->where('id', $bill)->value('invoice_no');

        $text = $this->message($this->link(route('invoices.show', $bill)), '8801700000011');
        $this->assertSame("Synthetic Rahim, আপনার বিল {$number}। মোট ৳১,২৫০.০০, বাকি ৳১,২৫০.০০। ধন্যবাদ।\nপরীক্ষার দোকান", $text);

        $this->receive($bill, '1250.00');
        $this->assertStringContainsString('পুরো টাকা পাওয়া গেছে', $this->message($this->link(route('invoices.show', $bill)), '8801700000011'));
    }

    public function test_the_message_is_in_the_language_of_the_screen(): void
    {
        [$owner, $tenant, $branch] = $this->shop('whatsapp-english');
        DB::table('tenants')->where('id', $tenant)->update(['name_en' => 'Test Studio']);
        $service = $this->service($tenant, '40.00');
        $bill = $this->sale($branch, $service, $this->customer($tenant, 'Synthetic Karim', '+97150000000'));
        $number = DB::table('invoices')->where('id', $bill)->value('invoice_no');
        $owner->forceFill(['locale' => 'en'])->save();

        // A number from abroad is taken as it is written.
        $this->assertSame("Synthetic Karim, your bill {$number}. Total ৳40.00, still to pay ৳40.00. Thank you.\nTest Studio",
            $this->message($this->link(route('invoices.show', $bill)), '97150000000'));
    }

    public function test_there_is_no_link_without_a_mobile_after_a_refusal_or_for_a_void_bill(): void
    {
        [, $tenant, $branch] = $this->shop('whatsapp-none');
        $service = $this->service($tenant, '10.00');

        $this->assertNull($this->link(route('invoices.show', $this->sale($branch, $service))));
        foreach ([null, '+880241000000', '01700000011'] as $phone) {
            $bill = $this->sale($branch, $service, $this->customer($tenant, 'Synthetic '.$phone, $phone));
            $this->assertNull($this->link(route('invoices.show', $bill)), (string) $phone);
        }

        $customer = $this->customer($tenant, 'Synthetic Salma', '+8801700000022');
        $bill = $this->sale($branch, $service, $customer);
        $this->assertNotNull($this->link(route('invoices.show', $bill)));
        $this->post(route('invoices.void.post', $bill), ['reason' => 'Synthetic mistake'])->assertSessionHasNoErrors();
        $this->assertNull($this->link(route('invoices.show', $bill)));

        $second = $this->sale($branch, $service, $customer);
        $this->consent($tenant, $customer, false, '2026-01-01 10:00:00');
        $this->assertNull($this->link(route('invoices.show', $second)));
        $this->assertNull($this->rows()[0]['whatsappUrl']);
        // The latest answer is the one that counts.
        $this->consent($tenant, $customer, true, '2026-01-02 10:00:00');
        $this->assertNotNull($this->link(route('invoices.show', $second)));
    }

    public function test_the_dues_report_offers_one_message_with_the_whole_amount(): void
    {
        [, $tenant, $branch] = $this->shop('whatsapp-dues');
        $service = $this->service($tenant, '100.00');
        $customer = $this->customer($tenant, 'Synthetic Rahim', '+8801700000011');
        $this->sale($branch, $service, $customer);
        $this->receive($this->sale($branch, $service, $customer), '30.00');
        $this->sale($branch, $service);

        $rows = $this->rows();

        $this->assertSame("Synthetic Rahim, আপনার ২ টি বিলে মোট ৳১৭০.০০ বাকি আছে। সময় করে দিয়ে যাবেন। ধন্যবাদ।\nপরীক্ষার দোকান",
            $this->message($rows[0]['whatsappUrl'], '8801700000011'));
        $this->assertNull($rows[1]['id']);
        $this->assertNull($rows[1]['whatsappUrl']);
    }

    public function test_people_who_may_not_see_phone_numbers_get_no_link(): void
    {
        [$owner, $tenant, $branch] = $this->shop('whatsapp-roles');
        $service = $this->service($tenant, '10.00');
        $bill = $this->sale($branch, $service, $this->customer($tenant, 'Synthetic Rahim', '+8801700000011'));

        foreach (['cashier', 'accountant'] as $role) {
            $this->actingAs($this->staff($tenant, $branch, $role))->withSession(['workspace_branch' => $branch]);
            $this->assertNull($this->link(route('invoices.show', $bill)), $role);
            $this->assertNull($this->rows()[0]['whatsappUrl'], $role);
        }

        $this->actingAs($this->staff($tenant, $branch, 'operator'))->withSession(['workspace_branch' => $branch]);
        $this->assertNotNull($this->link(route('invoices.show', $bill)));

        // Without the customer module there are no customer numbers to show at all.
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M13']])]);
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->assertNull($this->link(route('invoices.show', $bill)));
    }

    public function test_a_job_can_be_announced_only_while_it_is_ready(): void
    {
        [, $tenant, $branch] = $this->shop('whatsapp-job');
        $service = $this->service($tenant, '25.00');
        $customer = $this->customer($tenant, 'Synthetic Rahim', '+8801700000011');
        $this->post(route('jobs.store'), [
            'branch_id' => $branch, 'submission' => Str::uuid()->toString(), 'priority' => 'normal', 'customer_id' => $customer,
            'items' => [['service_id' => $service, 'quantity' => '2', 'quoted_price' => '25.00']],
        ])->assertSessionHasNoErrors();
        $job = DB::table('service_jobs')->where('tenant_id', $tenant)->first(['id', 'job_no']);

        $this->assertNull($this->link(route('jobs.show', $job->id)));
        $this->post(route('jobs.status', $job->id), ['status' => 'processing', 'version' => 1])->assertSessionHasNoErrors();
        $this->post(route('jobs.status', $job->id), ['status' => 'ready', 'version' => 2])->assertSessionHasNoErrors();

        $text = $this->message($this->link(route('jobs.show', $job->id)), '8801700000011');
        $this->assertSame("Synthetic Rahim, আপনার কাজ {$job->job_no} তৈরি হয়ে গেছে। টাকা ৳৫০.০০। দোকান থেকে নিয়ে যাবেন। ধন্যবাদ।\nপরীক্ষার দোকান", $text);

        $this->post(route('invoices.post', $job->id))->assertSessionHasNoErrors();
        $bill = (int) DB::table('invoices')->where('service_job_id', $job->id)->value('id');
        $this->receive($bill, '20.00');
        $this->assertStringContainsString('বাকি ৳৩০.০০।', $this->message($this->link(route('jobs.show', $job->id)), '8801700000011'));

        $this->receive($bill, '30.00');
        $paid = $this->message($this->link(route('jobs.show', $job->id)), '8801700000011');
        $this->assertStringNotContainsString('৳', $paid);

        $this->post(route('jobs.status', $job->id), ['status' => 'delivered', 'version' => 3])->assertSessionHasNoErrors();
        $this->assertNull($this->link(route('jobs.show', $job->id)));
    }

    private function link(string $url): ?string
    {
        return $this->props($this->get($url))['whatsappUrl'];
    }

    /** @return list<array<string, mixed>> */
    private function rows(): array
    {
        return $this->props($this->get(route('reports.dues')))['rows'];
    }

    /** @return array<string, mixed> */
    private function props(TestResponse $response): array
    {
        return $response->assertOk()->viewData('page')['props'];
    }

    private function message(?string $link, string $number): string
    {
        $this->assertNotNull($link);
        $this->assertStringStartsWith('https://wa.me/'.$number.'?text=', $link);

        return rawurldecode(Str::after($link, '?text='));
    }

    private function consent(int $tenant, int $customer, bool $decision, string $at): void
    {
        DB::table('consent_records')->insert([
            'tenant_id' => $tenant, 'customer_id' => $customer, 'purpose' => 'job_contact', 'decision' => $decision,
            'policy_version' => 'test', 'occurred_at' => $at, 'actor_user_id' => auth()->id(),
        ]);
    }

    /** @return array{User, int, int} */
    private function shop(string $slug): array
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
            'staff_limit' => 9, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(30),
            'terms_snapshot' => json_encode(['modules' => ['M12', 'M13']]), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $branch]);

        return [$owner, $tenant, $branch];
    }

    private function staff(int $tenant, int $branch, string $role): User
    {
        $user = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $user->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);

        return $user;
    }

    private function service(int $tenant, string $price): int
    {
        $category = DB::table('service_categories')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'PRINT', 'name_bn' => 'প্রিন্ট', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);

        return DB::table('services')->insertGetId([
            'tenant_id' => $tenant, 'category_id' => $category, 'code' => 'COPY', 'name_bn' => 'কপি',
            'unit' => 'page', 'base_price' => $price, 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function customer(int $tenant, string $name, ?string $phone): int
    {
        return DB::table('customers')->insertGetId(['tenant_id' => $tenant, 'name' => $name, 'phone' => $phone, 'created_at' => now(), 'updated_at' => now()]);
    }

    private function sale(int $branch, int $service, ?int $customer = null): int
    {
        $key = Str::uuid()->toString();
        $price = DB::table('services')->where('id', $service)->value('base_price');
        $this->post(route('invoices.counter.post'), [
            'branch_id' => $branch, 'submission' => $key, 'customer_id' => $customer,
            'items' => [['service_id' => $service, 'quantity' => '1', 'quoted_price' => $price, 'quoted_unit' => 'page']],
        ])->assertSessionHasNoErrors();

        return DB::table('invoices')->where('counter_key', $key)->value('id');
    }

    private function receive(int $invoice, string $amount): void
    {
        $this->post(route('invoices.receive', $invoice), [
            'amount' => $amount, 'method' => 'cash', 'idempotency_key' => Str::uuid()->toString(),
        ])->assertSessionHasNoErrors();
    }
}
