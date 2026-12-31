<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

/** What each service earned against what it cost to make. */
class ServiceProfitTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->travelTo(Carbon::parse('2026-12-20 06:00:00', 'UTC'));
    }

    public function test_a_bill_keeps_the_cost_of_its_day_and_the_report_takes_it_from_the_sales(): void
    {
        [, $branch, $copy, $print] = $this->shop('profit-figures');
        $this->put(route('reports.service-profit.costs'), ['costs' => [$copy => '২.৫০', $print => '']])->assertSessionHasNoErrors();

        $this->sell($branch, [['service_id' => $copy, 'quantity' => '4', 'quoted_price' => '10', 'quoted_unit' => 'item'], ['service_id' => $print, 'quantity' => '1', 'quoted_price' => '30', 'quoted_unit' => 'item']]);
        // A dearer paper tomorrow does not change what was earned today.
        $this->put(route('reports.service-profit.costs'), ['costs' => [$copy => '9']])->assertSessionHasNoErrors();

        $this->get(route('reports.service-profit'))->assertOk()->assertInertia(fn (AssertableInertia $page) => $page->component('ServiceProfit')
            ->where('totals.sales', '70.00')->where('totals.cost', '10.00')->where('totals.profit', '30.00')->where('totals.unknown', '30.00')
            ->where('rows.0.name_bn', 'ফটোকপি')->where('rows.0.sales', '40.00')->where('rows.0.cost', '10.00')->where('rows.0.profit', '30.00')
            ->where('rows.1.name_bn', 'ছবি প্রিন্ট')->where('rows.1.cost', null)->where('rows.1.profit', null)
            ->has('services', 2));
        // A cost given later fills the lines that had none.
        $this->put(route('reports.service-profit.costs'), ['costs' => [$print => '12']])->assertSessionHasNoErrors();
        $this->get(route('reports.service-profit'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('totals.cost', '22.00')->where('totals.profit', '48.00')->where('totals.unknown', '0.00'));

        // A voided bill leaves nothing behind.
        $this->post(route('invoices.void.post', DB::table('invoices')->value('id')), ['reason' => 'Synthetic reason'])->assertSessionHasNoErrors();
        $this->get(route('reports.service-profit'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('totals.sales', '0.00')->where('totals.profit', '0.00')->has('rows', 0));
    }

    public function test_the_owner_gives_the_cost_on_the_service_form_and_an_empty_one_takes_it_away(): void
    {
        [, , $copy] = $this->shop('profit-form');
        $service = DB::table('services')->where('id', $copy)->first();
        $form = ['code' => $service->code, 'name_bn' => $service->name_bn, 'category_id' => $service->category_id, 'unit' => 'item',
            'base_price' => '10', 'is_public' => false, 'active' => true];
        $url = route('catalog.services.update', ['profit-form', $copy]);

        $this->put($url, [...$form, 'unit_cost' => '৩.২৫'])->assertSessionHasNoErrors();
        $this->assertSame(3.25, (float) DB::table('services')->where('id', $copy)->value('unit_cost'));
        $this->get(route('catalog.services.edit', ['profit-form', $copy]))->assertInertia(fn (AssertableInertia $page) => $page->where('entry.unit_cost', '3.25'));
        // Not sent at all, the cost stays.
        $this->put($url, $form)->assertSessionHasNoErrors();
        $this->assertSame(3.25, (float) DB::table('services')->where('id', $copy)->value('unit_cost'));
        $this->put($url, [...$form, 'unit_cost' => ''])->assertSessionHasNoErrors();
        $this->assertNull(DB::table('services')->where('id', $copy)->value('unit_cost'));
        $this->put($url, [...$form, 'unit_cost' => '-1'])->assertSessionHasErrors('unit_cost');
    }

    public function test_only_the_owner_changes_costs_and_counter_staff_do_not_see_the_report(): void
    {
        [$tenant, $branch, $copy] = $this->shop('profit-guarded');
        foreach (['manager' => true, 'cashier' => false] as $role => $reads) {
            $member = User::factory()->create();
            DB::table('memberships')->insert([
                'tenant_id' => $tenant, 'user_id' => $member->id, 'branch_id' => $branch, 'all_branches' => false,
                'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
            ]);
            TenantRoles::assign($member, $tenant, $role);
            $this->actingAs($member)->withSession(['workspace_branch' => $branch]);
            $reads
                ? $this->get(route('reports.service-profit'))->assertInertia(fn (AssertableInertia $page) => $page->where('services', null))
                : $this->get(route('reports.service-profit'))->assertForbidden();
            $this->put(route('reports.service-profit.costs'), ['costs' => [$copy => '1']])->assertForbidden();
        }

        $this->flushSession();
        [, $elsewhere] = $this->shop('profit-other');
        // Another shop's service is passed over.
        $this->put(route('reports.service-profit.costs'), ['costs' => [$copy => '1']])->assertSessionHasNoErrors();
        $this->assertNull(DB::table('services')->where('id', $copy)->value('unit_cost'));
    }

    /** @return array{int, int, int, int} the shop, its branch and two services */
    private function shop(string $slug): array
    {
        auth()->guard('web')->logout();
        $owner = User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertSessionHasNoErrors();
        $tenant = (int) DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = (int) DB::table('branches')->where('tenant_id', $tenant)->value('id');
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00', 'term_days' => 30,
            'branch_limit' => 2, 'staff_limit' => 5, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(20),
            'terms_snapshot' => json_encode(['modules' => ['M02', 'M12', 'M13']]), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $category = DB::table('service_categories')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'own', 'name_bn' => 'প্রিন্ট', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $services = [];
        foreach (['own-copy' => 'ফটোকপি', 'own-photo' => 'ছবি প্রিন্ট'] as $code => $name) {
            $services[] = DB::table('services')->insertGetId([
                'tenant_id' => $tenant, 'category_id' => $category, 'code' => $code, 'name_bn' => $name, 'unit' => 'item',
                'base_price' => '10.00', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        $this->withSession(['workspace_branch' => $branch]);

        return [$tenant, $branch, ...$services];
    }

    /** @param list<array<string, mixed>> $items */
    private function sell(int $branch, array $items): void
    {
        $this->post(route('invoices.counter.post'), [
            'branch_id' => $branch, 'submission' => Str::uuid()->toString(), 'received' => '0', 'rest' => 'due', 'items' => $items,
        ])->assertSessionHasNoErrors();
    }
}
