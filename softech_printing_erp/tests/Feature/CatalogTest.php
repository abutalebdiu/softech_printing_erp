<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use RuntimeException;
use Tests\TestCase;

class CatalogTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_owner_can_manage_a_catalog_with_exact_prices_and_both_languages(): void
    {
        $this->withoutVite();
        [$owner, $tenant, $branch] = $this->shop('demo-shop');
        $this->withSession(['workspace_branch' => $branch]);
        $categories = route('catalog.categories.index', 'demo-shop');
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.catalog', $categories));
        $this->post($categories, [...$this->category(), 'sort_order' => '৩', 'tenant_id' => 999, 'archived_at' => now()->toDateTimeString()])
            ->assertRedirect($categories)->assertSessionHas('status', 'পরিবর্তন সেভ হয়েছে।');

        $category = DB::table('service_categories')->firstOrFail();
        $this->assertDatabaseHas('service_categories', ['tenant_id' => $tenant, 'id' => $category->id, 'code' => 'print', 'sort_order' => 3, 'archived_at' => null]);
        $services = route('catalog.services.index', 'demo-shop');
        $this->post($services, [...$this->service($category->id), 'base_price' => '৯৯৯৯৯৯৯৯৯৯৯৯৯৯৯৯.৯৯', 'pricing_rules' => ['unsafe' => true]])
            ->assertRedirect($services);
        $record = DB::table('services')->firstOrFail();
        $this->assertDatabaseHas('services', ['tenant_id' => $tenant, 'base_price' => '9999999999999999.99', 'pricing_rules' => null]);
        $edit = route('catalog.services.edit', ['demo-shop', $record->id]);
        $update = route('catalog.services.update', ['demo-shop', $record->id]);

        $this->get($edit)->assertInertia(fn (AssertableInertia $page) => $page
            ->component('CatalogForm', shouldExist: false)->where('locale', 'bn')->where('entry.base_price', '9999999999999999.99')
            ->where('categories.0.name_bn', 'প্রিন্ট'));
        $this->actingAs($owner->fresh())->put(route('language'), ['locale' => 'en'])->assertRedirect();
        $this->actingAs($owner->fresh());
        $data = [...$this->service($category->id), 'base_price' => '0012.5', 'active' => false, 'is_public' => true];
        $this->put($update, $data)->assertRedirect($services)->assertSessionHas('status', 'Changes saved.');
        $this->put($update, $data)->assertRedirect($services);
        $this->get($services)->assertInertia(fn (AssertableInertia $page) => $page
            ->component('CatalogIndex', shouldExist: false)->where('locale', 'en')->where('entries.data.0.base_price', '12.50')
            ->where('entries.data.0.category.name_en', 'Printing')->where('entries.data.0.is_public', true)
            ->where('entries.data.0.active', false));
        $this->assertSame(1, DB::table('audit_logs')->where('tenant_id', $tenant)->where('event_code', 'service.updated')->count());
    }

    public function test_a_stale_shop_tab_cannot_write_to_another_shop_and_ids_are_tenant_scoped(): void
    {
        [$owner, $firstTenant, $firstBranch] = $this->shop('first-shop');
        [, $secondTenant, $secondBranch] = $this->shop('second-shop', $owner);
        $first = $this->categoryRow($firstTenant, 'print');
        $second = $this->categoryRow($secondTenant, 'print');
        $this->withSession(['workspace_branch' => $firstBranch]);

        $firstServices = route('catalog.services.index', 'first-shop');
        $this->from($firstServices)->post($firstServices, $this->service($second))->assertSessionHasErrors('category_id');
        $this->get(route('catalog.categories.edit', ['first-shop', $second]))->assertNotFound();
        $this->put(route('catalog.categories.update', ['first-shop', $second]), $this->category())->assertNotFound();
        $this->post(route('catalog.categories.archive', ['first-shop', $second]))->assertNotFound();
        $this->post($firstServices, $this->service($first))->assertRedirect($firstServices);
        $this->withSession(['workspace_branch' => $secondBranch])->post($firstServices, $this->service($first))->assertNotFound();
        $this->assertDatabaseCount('services', 1);
    }

    public function test_catalog_requires_selected_branch_ownership_and_current_m02_access(): void
    {
        $this->withoutVite();
        [$owner, $tenant, $branch] = $this->shop('protected-shop', modules: ['M03']);
        $url = route('catalog.categories.index', 'protected-shop');
        $this->get($url)->assertNotFound();
        $this->withSession(['workspace_branch' => $branch])->get($url)->assertForbidden();
        $this->post($url, $this->category())->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.catalog', null));

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M02']])]);
        $this->get($url)->assertOk();
        $staff = User::factory()->create(['platform_plan_manager' => true]);
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'user_id' => $staff->id, 'branch_id' => $branch, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->actingAs($staff)->get($url)->assertNotFound();
        $this->actingAs($owner);
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()]);
        $this->get($url)->assertForbidden();
        DB::table('branches')->where('id', $branch)->update(['archived_at' => now()]);
        $this->get($url)->assertNotFound();
    }

    public function test_validation_rejects_duplicate_codes_and_invalid_pricing(): void
    {
        [, $tenant, $branch] = $this->shop('my-catalog');
        $this->withSession(['workspace_branch' => $branch]);
        $category = $this->categoryRow($tenant, 'print');
        $categoryUrl = route('catalog.categories.index', 'my-catalog');
        $serviceUrl = route('catalog.services.index', 'my-catalog');

        $this->from($categoryUrl)->post($categoryUrl, $this->category())->assertSessionHasErrors('code');
        $this->from($serviceUrl)->post($serviceUrl, [...$this->service($category), 'base_price' => '1.234', 'unit' => 'unknown'])
            ->assertSessionHasErrors(['base_price', 'unit']);
        $this->post($serviceUrl, [...$this->service($category), 'base_price' => '-0.01'])->assertSessionHasErrors('base_price');
        $this->assertDatabaseCount('services', 0);
    }

    public function test_a_code_is_made_when_none_is_written_and_kept_on_an_edit(): void
    {
        [, $tenant, $branch] = $this->shop('coded-shop');
        $this->withSession(['workspace_branch' => $branch]);
        // One code is already taken by hand, so it is stepped over.
        $taken = $this->categoryRow($tenant, 'c2');
        $categories = route('catalog.categories.index', 'coded-shop');

        $this->post($categories, [...$this->category(), 'code' => ''])->assertRedirect($categories);
        $this->assertDatabaseHas('service_categories', ['tenant_id' => $tenant, 'code' => 'c3']);
        $this->post(route('catalog.services.index', 'coded-shop'), [...$this->service($taken), 'code' => ''])->assertSessionHasNoErrors();
        $service = DB::table('services')->where('tenant_id', $tenant)->first();
        $this->assertSame('s1', $service->code);
        $this->put(route('catalog.services.update', ['coded-shop', $service->id]), [...$this->service($taken), 'code' => '', 'base_price' => '3.00'])
            ->assertSessionHasNoErrors();
        $this->assertDatabaseHas('services', ['id' => $service->id, 'code' => 's1', 'base_price' => '3.00']);
    }

    public function test_the_first_category_of_a_new_shop_leads_on_to_its_first_service(): void
    {
        $this->withoutVite();
        [, , $branch] = $this->shop('new-shop');
        $this->withSession(['workspace_branch' => $branch]);
        $store = route('catalog.categories.store', 'new-shop');

        $this->get(route('catalog.categories.create', ['shop' => 'new-shop', 'first' => 1]))
            ->assertInertia(fn (AssertableInertia $page) => $page->where('actionUrl', $store.'?first=1'));
        $this->post($store.'?first=1', $this->category())
            ->assertRedirect(route('catalog.services.create', 'new-shop'))
            ->assertSessionHas('status', 'ক্যাটাগরি সেভ হয়েছে। এবার প্রথম সার্ভিস আর তার দাম লিখুন।');
    }

    public function test_archive_and_restore_keep_history_and_enforce_category_dependencies(): void
    {
        $this->withoutVite();
        [, $tenant, $branch] = $this->shop('archive-shop');
        $this->withSession(['workspace_branch' => $branch]);
        $category = $this->categoryRow($tenant, 'print');
        $serviceUrl = route('catalog.services.index', 'archive-shop');
        $categoryUrl = route('catalog.categories.index', 'archive-shop');
        $this->post($serviceUrl, $this->service($category))->assertRedirect();
        $service = DB::table('services')->value('id');
        $categoryActions = ['archive-shop', $category];
        $serviceActions = ['archive-shop', $service];
        $archiveCategory = route('catalog.categories.archive', $categoryActions);
        $archiveService = route('catalog.services.archive', $serviceActions);
        $restoreService = route('catalog.services.restore', $serviceActions);
        $this->from($categoryUrl)->put(route('catalog.categories.update', $categoryActions), [...$this->category(), 'active' => false])
            ->assertSessionHasErrors('active');
        $this->post($archiveCategory)->assertSessionHasErrors('entry');
        $this->from($serviceUrl)->post($archiveService)->assertRedirect($serviceUrl);
        $this->post($archiveService)->assertRedirect($serviceUrl);
        $this->get($serviceUrl)->assertInertia(fn (AssertableInertia $page) => $page->has('entries.data', 0));
        $this->get($serviceUrl.'?state=archived')->assertInertia(fn (AssertableInertia $page) => $page->where('entries.data.0.id', $service));

        $this->post($archiveCategory)->assertRedirect();
        $this->post($restoreService)->assertSessionHasErrors('entry');
        $this->post(route('catalog.categories.restore', $categoryActions))->assertRedirect();
        $this->post($restoreService)->assertRedirect();
        $this->assertDatabaseHas('service_categories', ['id' => $category, 'archived_at' => null, 'active' => false]);
        $this->assertDatabaseHas('services', ['id' => $service, 'category_id' => $category, 'archived_at' => null, 'active' => false]);
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'service.archived')->count());
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'service.restored')->count());
    }

    public function test_database_rejects_a_service_linked_to_another_tenants_category(): void
    {
        [, $tenant] = $this->shop('catalog-one');
        [, $foreignTenant] = $this->shop('catalog-two');
        $foreignCategory = $this->categoryRow($foreignTenant, 'external');
        $this->expectException(QueryException::class);
        DB::table('services')->insert([
            ...$this->service($foreignCategory), 'tenant_id' => $tenant, 'code' => 'copy',
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    public function test_catalog_paginates_and_loads_category_names_in_one_query(): void
    {
        $this->withoutVite();
        [, $tenant, $branch] = $this->shop('large-catalog');
        $this->withSession(['workspace_branch' => $branch]);
        $category = $this->categoryRow($tenant, 'print');
        $url = route('catalog.services.index', 'large-catalog');
        $rows = [];
        for ($index = 1; $index <= 100; $index++) {
            $rows[] = [
                ...$this->service($category), 'tenant_id' => $tenant, 'code' => 'copy-'.$index,
                'name_bn' => $index === 1 ? 'ছাড় ১০%' : 'কপি '.$index,
                'created_at' => now(), 'updated_at' => now(),
            ];
        }
        DB::table('services')->insert(array_slice($rows, 0, 25));
        $reads = 0;
        DB::listen(function (QueryExecuted $query) use (&$reads): void {
            if (preg_match('/^select\b.*\b(?:services|service_categories)\b/i', $query->sql)) {
                $reads++;
            }
        });

        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page->where('entries.total', 25)->has('entries.data', 25)->where('entries.next_page_url', null));
        $this->assertSame(3, $reads);
        DB::table('services')->insert(array_slice($rows, 25));
        $reads = 0;
        $this->get($url.'?page=4')->assertInertia(fn (AssertableInertia $page) => $page
            ->where('entries.total', 100)->has('entries.data', 25)->where('entries.data.0.code', 'copy-76')->where('entries.data.0.category.name_bn', 'প্রিন্ট'));
        $this->assertSame(3, $reads);
        $this->get($url.'?q=%25')->assertInertia(fn (AssertableInertia $page) => $page
            ->where('entries.total', 1)->where('entries.data.0.name_bn', 'ছাড় ১০%'));
    }

    public function test_catalog_write_rolls_back_when_its_audit_fails(): void
    {
        [, , $branch] = $this->shop('catalog-audit');
        $this->withSession(['workspace_branch' => $branch]);
        DB::listen(function (QueryExecuted $query): void {
            if (in_array('service_category.created', $query->bindings, true)) {
                throw new RuntimeException('Could not append catalog audit');
            }
        });

        $this->post(route('catalog.categories.store', 'catalog-audit'), $this->category())->assertServerError();
        $this->assertDatabaseCount('service_categories', 0);
    }

    public function test_catalog_generator_previews_only_allowlisted_resources_and_refuses_overwrites(): void
    {
        $path = app_path('ServiceCategoryFields.php');
        $original = hash_file('sha256', $path);
        $args = ['entity' => 'ServiceCategory', '--module' => 'Catalog', '--tenant' => true];
        $this->artisan('app:crud', [...$args, '--dry-run' => true])->expectsOutput('app/ServiceCategoryFields.php')->assertSuccessful();
        $this->artisan('app:crud', $args)->assertFailed();
        $this->artisan('app:crud', ['entity' => 'Subscription', '--module' => 'Catalog', '--tenant' => true, '--dry-run' => true])->assertFailed();
        $this->assertSame($original, hash_file('sha256', $path));
    }

    /** @return array{User, int, int} */
    private function shop(string $slug, ?User $owner = null, array $modules = ['M02']): array
    {
        $owner ??= User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertRedirect();
        $tenant = DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = DB::table('branches')->where('tenant_id', $tenant)->value('id');
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'পরীক্ষার প্ল্যান', 'name_en' => 'Test plan', 'price' => '0.00',
            'term_days' => 30, 'branch_limit' => 1, 'staff_limit' => 5, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active',
            'starts_at' => now()->subDay(), 'ends_at' => now()->addDay(),
            'terms_snapshot' => json_encode(['modules' => $modules]), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return [$owner, $tenant, $branch];
    }

    private function categoryRow(int $tenant, string $code): int
    {
        return DB::table('service_categories')->insertGetId([
            ...$this->category(), 'tenant_id' => $tenant, 'code' => $code, 'sort_order' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function category(): array
    {
        return ['code' => 'PRINT', 'name_bn' => 'প্রিন্ট', 'name_en' => 'Printing', 'sort_order' => 0, 'active' => true];
    }

    private function service(int $category): array
    {
        return [
            'code' => 'b-w_copy', 'name_bn' => 'সাদা-কালো কপি', 'name_en' => 'Black and white copy',
            'category_id' => $category, 'unit' => 'page', 'base_price' => '2.50', 'active' => true, 'is_public' => false,
        ];
    }
}
