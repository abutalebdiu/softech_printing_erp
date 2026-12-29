<?php

namespace Tests\Feature;

use App\Models\User;
use App\TemplateLibrary;
use App\TemplatePresets;
use App\TenantRoles;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Inertia\Testing\AssertableInertia;
use RuntimeException;
use Tests\TestCase;

class TemplateLibraryTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_every_starter_template_is_complete_and_ready_to_publish(): void
    {
        $presets = TemplatePresets::all();
        $this->assertCount(16, $presets);
        $this->assertSame(16, count(array_unique(array_column($presets, 'code'))));

        foreach ($presets as $preset) {
            $keys = array_column($preset['fields'], 'key');
            $used = TemplateLibrary::placeholders($preset['layout']['title'], $preset['layout']['body']);
            $this->assertSame([], array_diff($used, $keys), $preset['code'].' uses a field it does not define');
            $this->assertSame([], array_diff($keys, $used), $preset['code'].' defines a field it never uses');
            $this->assertSame(count($keys), count(array_unique($keys)), $preset['code'].' repeats a field key');
            $this->assertLessThanOrEqual(TemplateLibrary::MAX_FIELDS, count($keys));
            $this->assertLessThanOrEqual(TemplateLibrary::MAX_BODY, mb_strlen($preset['layout']['body']));
            $this->assertContains($preset['type'], TemplateLibrary::TYPES);
            $this->assertContains($preset['layout']['page'], TemplateLibrary::PAGES);
            $this->assertContains($preset['locale'], TemplateLibrary::LOCALES);
            $this->assertArrayHasKey($preset['category'], TemplatePresets::CATEGORIES);
            foreach ($preset['fields'] as $field) {
                $this->assertMatchesRegularExpression(TemplateLibrary::KEY_PATTERN, $field['key']);
                $this->assertContains($field['type'], TemplateLibrary::FIELD_TYPES);
                $this->assertLessThanOrEqual(80, mb_strlen($field['label']));
            }
        }
    }

    public function test_starter_templates_are_added_once_and_can_be_used_at_once(): void
    {
        [, $tenant] = $this->shop('starter-shop');
        $this->get(route('templates.index'))->assertInertia(fn (AssertableInertia $page) => $page->component('Templates')
            ->has('templates.data', 0)->where('startersUrl', route('templates.starters'))->where('createUrl', route('templates.create')));

        $this->post(route('templates.starters'))->assertRedirect(route('templates.index'))
            ->assertSessionHas('status', __('templates.starters_added', ['count' => 16]));
        $this->assertDatabaseCount('template_categories', 4);
        $this->assertSame(16, DB::table('templates')->where('tenant_id', $tenant)->where('status', 'published')->count());
        $this->assertSame(16, DB::table('template_versions')->whereNotNull('published_at')->count());

        $this->post(route('templates.starters'))->assertSessionHas('status', __('templates.starters_present'));
        $this->assertDatabaseCount('templates', 16);
        $this->assertDatabaseCount('template_versions', 16);
        $this->assertSame(['template.starters_added'], DB::table('audit_logs')->where('subject_type', 'templates')->pluck('event_code')->all());

        $this->get(route('templates.index'))->assertInertia(fn (AssertableInertia $page) => $page->has('templates.data', 16)
            ->where('templates.data.0.status', 'published')->where('templates.data.0.live_version', 1)->where('templates.data.0.latest_version', 1));

        $leave = DB::table('templates')->where('code', 'starter-application-leave-en')->first();
        $this->get(route('templates.use', $leave->id))->assertInertia(fn (AssertableInertia $page) => $page->component('TemplateUse')
            ->where('template.locale', 'en')->where('template.version', 1)->where('layout.page', 'a4')
            ->where('fields.0.key', TemplatePresets::all()[array_search('starter-application-leave-en', array_column(TemplatePresets::all(), 'code'), true)]['fields'][0]['key']));
        $card = DB::table('templates')->where('code', 'starter-visiting-card-bn')->value('id');
        $this->get(route('templates.use', $card))->assertInertia(fn (AssertableInertia $page) => $page->where('layout.page', 'card'));
    }

    public function test_a_template_stays_a_draft_until_published_and_every_change_after_that_is_a_new_version(): void
    {
        [, $tenant] = $this->shop('versions-shop');
        $category = $this->category($tenant);
        $input = $this->input($category);

        $this->post(route('templates.store'), $input)->assertSessionHasNoErrors()->assertRedirect(route('templates.index'))
            ->assertSessionHas('status', __('templates.saved'));
        $id = (int) DB::table('templates')->value('id');
        $this->assertDatabaseHas('templates', ['id' => $id, 'status' => 'draft', 'revision' => 1, 'tenant_id' => $tenant]);
        $this->assertStringStartsWith('custom-', DB::table('templates')->value('code'));
        $this->assertDatabaseHas('template_versions', ['template_id' => $id, 'version' => 1, 'published_at' => null]);
        $this->get(route('templates.use', $id))->assertNotFound();
        $this->get(route('templates.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('templates.data.0.status', 'draft')
            ->where('templates.data.0.live_version', null)->where('templates.data.0.useUrl', null));
        $this->get(route('templates.edit', $id))->assertInertia(fn (AssertableInertia $page) => $page->component('TemplateForm')
            ->where('template.revision', 1)->where('template.published', false)->where('template.fields.0.key', 'name'));

        $update = route('templates.update', $id);
        $this->put($update, [...$input, 'revision' => 1])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('templates', ['id' => $id, 'revision' => 1]);
        $this->put($update, [...$input, 'title_bn' => 'নতুন নাম', 'revision' => 1])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('templates', ['id' => $id, 'title_bn' => 'নতুন নাম', 'revision' => 2]);
        $this->assertDatabaseCount('template_versions', 1);
        $this->put($update, [...$input, 'revision' => 1])->assertRedirect(route('templates.edit', $id))
            ->assertSessionHasErrors(['template' => __('templates.template_changed')]);

        $this->put($update, [...$input, 'title_bn' => 'নতুন নাম', 'revision' => 2, 'publish' => true])->assertSessionHasNoErrors()
            ->assertSessionHas('status', __('templates.published'));
        $this->assertDatabaseHas('templates', ['id' => $id, 'status' => 'published', 'revision' => 3]);
        $first = DB::table('template_versions')->where('version', 1)->first();
        $this->assertNotNull($first->published_at);
        $this->get(route('templates.use', $id))->assertInertia(fn (AssertableInertia $page) => $page->where('template.version', 1)
            ->where('layout.body', $input['body'])->where('layout.title_align', 'center'));

        $newBody = "বদলানো লেখা {{name}}\n\n{{date}}";
        $this->put($update, [...$input, 'title_bn' => 'নতুন নাম', 'body' => $newBody, 'revision' => 3])->assertSessionHasNoErrors();
        $this->assertDatabaseCount('template_versions', 2);
        $this->assertDatabaseHas('templates', ['id' => $id, 'status' => 'published', 'revision' => 4]);
        $this->assertEquals($first, DB::table('template_versions')->where('version', 1)->first(), 'a published version is never edited');
        $this->get(route('templates.use', $id))->assertInertia(fn (AssertableInertia $page) => $page->where('template.version', 1)->where('layout.body', $input['body']));
        $this->get(route('templates.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('templates.data.0.live_version', 1)
            ->where('templates.data.0.latest_version', 2));
        $this->get(route('templates.edit', $id))->assertInertia(fn (AssertableInertia $page) => $page->where('template.version', 2)
            ->where('template.published', false)->where('template.layout.body', $newBody));

        $this->put($update, [...$input, 'title_bn' => 'নতুন নাম', 'body' => $newBody."\n\nশেষ", 'revision' => 4])->assertSessionHasNoErrors();
        $this->assertDatabaseCount('template_versions', 2);
        $this->put($update, [...$input, 'title_bn' => 'নতুন নাম', 'body' => $newBody."\n\nশেষ", 'revision' => 5, 'publish' => true])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('templates', ['id' => $id, 'revision' => 6]);
        $this->get(route('templates.use', $id))->assertInertia(fn (AssertableInertia $page) => $page->where('template.version', 2)
            ->where('layout.body', $newBody."\n\nশেষ"));
        $this->assertEquals($first, DB::table('template_versions')->where('version', 1)->first());

        $this->assertSame(
            ['template.created', 'template.updated', 'template.published', 'template.updated', 'template.updated', 'template.published'],
            DB::table('audit_logs')->where('subject_type', 'templates')->orderBy('id')->pluck('event_code')->all(),
        );
    }

    public function test_content_is_checked_before_anything_is_saved(): void
    {
        [, $tenant] = $this->shop('validation-shop');
        $category = $this->category($tenant);
        $input = $this->input($category);
        $store = route('templates.store');

        $this->post($store, [...$input, 'body' => 'প্রিয় {{ghost}}'])->assertRedirect(route('templates.create'))
            ->assertSessionHasErrors(['body' => __('templates.unknown_field', ['fields' => 'ghost'])]);
        $this->post($store, [...$input, 'body' => 'শুধু {{name}}', 'publish' => true])
            ->assertSessionHasErrors(['fields' => __('templates.unused_field', ['fields' => 'date'])]);
        $this->post($store, [...$input, 'body' => '', 'publish' => true])->assertSessionHasErrors('body');
        $this->post($store, [...$input, 'fields' => [...$input['fields'], ['key' => 'name', 'label' => 'আবার', 'type' => 'text', 'required' => false]]])
            ->assertSessionHasErrors('fields.2.key');
        $this->post($store, [...$input, 'fields' => [['key' => 'Bad Key', 'label' => 'নাম', 'type' => 'text', 'required' => true]], 'body' => ''])
            ->assertSessionHasErrors('fields.0.key');
        $this->post($store, [...$input, 'fields' => [['key' => 'a', 'label' => str_repeat('ক', 81), 'type' => 'file', 'required' => true]], 'body' => '{{a}}'])
            ->assertSessionHasErrors(['fields.0.label', 'fields.0.type']);
        $this->post($store, [...$input, 'fields' => array_map(fn (int $number): array => ['key' => 'f'.$number, 'label' => 'ঘর', 'type' => 'text', 'required' => false], range(1, 31)), 'body' => ''])
            ->assertSessionHasErrors('fields');
        $this->post($store, [...$input, 'page' => 'legal', 'type' => 'passport', 'locale' => 'fr', 'title_align' => 'right', 'body' => str_repeat('ক', 8001)])
            ->assertSessionHasErrors(['page', 'type', 'locale', 'title_align', 'body']);
        $this->post($store, [...$input, 'category_id' => $category + 999])->assertSessionHasErrors('category_id');
        $this->post($store, [...$input, 'revision' => 1])->assertSessionHasErrors('revision');
        $this->assertDatabaseCount('templates', 0);

        $this->post($store, [...$input, 'fields' => [], 'body' => 'কোনো ঘর ছাড়া চিঠি', 'title' => ''])->assertSessionHasNoErrors();
        $this->assertDatabaseCount('templates', 1);
        $this->post($store, [...$input, 'body' => 'শুধু {{name}}'])->assertSessionHasNoErrors();
        $this->assertDatabaseCount('templates', 2);
    }

    public function test_a_draft_is_saved_with_an_empty_body_and_without_the_optional_titles(): void
    {
        [$owner, $tenant] = $this->shop('bare-draft');
        $input = [...$this->input($this->category($tenant)), 'body' => ''];
        unset($input['title_en'], $input['title']);

        $this->actingAs($owner)->post(route('templates.store'), $input)->assertSessionHasNoErrors()->assertRedirect();

        $this->assertDatabaseHas('templates', ['tenant_id' => $tenant, 'title_en' => null, 'status' => 'draft']);
    }

    public function test_templates_can_be_archived_and_restored_without_losing_their_versions(): void
    {
        [, $tenant] = $this->shop('archive-shop');
        $category = $this->category($tenant);
        $this->post(route('templates.store'), [...$this->input($category), 'publish' => true])->assertSessionHasNoErrors();
        $this->post(route('templates.store'), [...$this->input($category), 'title_bn' => 'খসড়া চিঠি'])->assertSessionHasNoErrors();
        [$published, $draft] = DB::table('templates')->orderBy('id')->pluck('id')->all();
        $revision = (int) DB::table('templates')->where('id', $published)->value('revision');

        $this->post(route('templates.state', [$published, 'archive']), ['revision' => $revision + 5])->assertSessionHasErrors('template');
        $this->post(route('templates.state', [$published, 'archive']), ['revision' => $revision])->assertRedirect(route('templates.index', ['archived' => '1']))
            ->assertSessionHas('status', __('templates.archived'));
        $this->post(route('templates.state', [$published, 'archive']), ['revision' => $revision])->assertSessionHasNoErrors();
        $this->get(route('templates.use', $published))->assertNotFound();
        $this->get(route('templates.edit', $published))->assertNotFound();
        $this->put(route('templates.update', $published), [...$this->input($category), 'revision' => $revision + 1])->assertNotFound();
        $this->get(route('templates.index'))->assertInertia(fn (AssertableInertia $page) => $page->has('templates.data', 1)->where('templates.data.0.id', $draft));
        $this->get(route('templates.index', ['archived' => '1']))->assertInertia(fn (AssertableInertia $page) => $page->has('templates.data', 1)
            ->where('templates.data.0.id', $published)->where('templates.data.0.status', 'archived')->where('templates.data.0.editUrl', null)
            ->where('templates.data.0.stateUrl', route('templates.state', [$published, 'restore'])));

        $this->post(route('templates.state', [$published, 'restore']), ['revision' => $revision + 1])->assertRedirect(route('templates.index'))
            ->assertSessionHas('status', __('templates.restored'));
        $this->assertDatabaseHas('templates', ['id' => $published, 'status' => 'published', 'archived_at' => null]);
        $this->get(route('templates.use', $published))->assertOk();

        $this->post(route('templates.state', [$draft, 'archive']), ['revision' => 1])->assertSessionHasNoErrors();
        $this->post(route('templates.state', [$draft, 'restore']), ['revision' => 2])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('templates', ['id' => $draft, 'status' => 'draft']);
        $this->post(route('templates.state', [$draft, 'delete']), ['revision' => 3])->assertNotFound();
        $this->assertSame(
            ['template.created', 'template.published', 'template.created', 'template.archived', 'template.restored', 'template.archived', 'template.restored'],
            DB::table('audit_logs')->where('subject_type', 'templates')->orderBy('id')->pluck('event_code')->all(),
        );
    }

    public function test_only_document_staff_can_use_templates_and_only_managers_can_change_them(): void
    {
        $index = route('templates.index');
        $this->get($index)->assertRedirect(route('login'));
        [$owner, $tenant, $branch] = $this->shop('template-roles');
        $category = $this->category($tenant);
        $this->post(route('templates.store'), [...$this->input($category), 'publish' => true])->assertSessionHasNoErrors();
        $id = (int) DB::table('templates')->value('id');
        $input = [...$this->input($category), 'revision' => 2];

        $operator = $this->staff($tenant, $branch, 'operator');
        $this->actingAs($operator)->withSession(['workspace_branch' => $branch]);
        $this->get($index)->assertInertia(fn (AssertableInertia $page) => $page->has('templates.data', 1)->where('createUrl', null)->where('startersUrl', null)
            ->where('templates.data.0.editUrl', null)->where('templates.data.0.stateUrl', null)->where('templates.data.0.useUrl', route('templates.use', $id)));
        $this->get(route('templates.use', $id))->assertOk();
        $this->get(route('templates.create'))->assertForbidden();
        $this->get(route('templates.edit', $id))->assertForbidden();
        $this->post(route('templates.store'), $this->input($category))->assertForbidden();
        $this->put(route('templates.update', $id), $input)->assertForbidden();
        $this->post(route('templates.starters'))->assertForbidden();
        $this->post(route('templates.state', [$id, 'archive']), ['revision' => 2])->assertForbidden();

        $cashier = $this->staff($tenant, $branch, 'cashier');
        $this->actingAs($cashier)->withSession(['workspace_branch' => $branch]);
        $this->get($index)->assertForbidden();
        $this->get(route('templates.use', $id))->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.templates', null));

        $manager = $this->staff($tenant, $branch, 'manager');
        $this->actingAs($manager)->withSession(['workspace_branch' => $branch]);
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.templates', $index));
        $this->put(route('templates.update', $id), [...$input, 'title_bn' => 'ম্যানেজারের বদল'])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('templates', ['id' => $id, 'title_bn' => 'ম্যানেজারের বদল']);

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M13']])]);
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->get($index)->assertForbidden();
        $this->post(route('templates.starters'))->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.templates', null));
        $this->assertDatabaseCount('templates', 1);
    }

    public function test_a_shop_never_sees_or_changes_another_shops_templates(): void
    {
        [, $tenant] = $this->shop('isolation-one');
        $category = $this->category($tenant);
        $this->post(route('templates.store'), [...$this->input($category), 'publish' => true])->assertSessionHasNoErrors();
        $id = (int) DB::table('templates')->value('id');
        $branchOfSameShop = DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'OTHER', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $branchOfSameShop])->get(route('templates.index'))
            ->assertInertia(fn (AssertableInertia $page) => $page->has('templates.data', 1));

        [, $other, $otherBranch] = $this->shop('isolation-two');
        $this->get(route('templates.index'))->assertInertia(fn (AssertableInertia $page) => $page->has('templates.data', 0)->has('categories', 0));
        $this->get(route('templates.use', $id))->assertNotFound();
        $this->get(route('templates.edit', $id))->assertNotFound();
        $this->put(route('templates.update', $id), [...$this->input($this->category($other)), 'revision' => 2])->assertNotFound();
        $this->post(route('templates.state', [$id, 'archive']), ['revision' => 2])->assertNotFound();
        $this->post(route('templates.store'), [...$this->input($category)])->assertSessionHasErrors('category_id');
        $this->assertSame('published', DB::table('templates')->where('id', $id)->value('status'));
        $this->assertSame($otherBranch, (int) DB::table('branches')->where('tenant_id', $other)->value('id'));
    }

    public function test_the_list_costs_the_same_number_of_queries_however_many_templates_there_are(): void
    {
        [, $tenant] = $this->shop('query-count');
        $category = $this->category($tenant);
        $this->post(route('templates.store'), [...$this->input($category), 'publish' => true]);

        $count = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->get(route('templates.index'))->assertOk();
            $total = count(DB::getQueryLog());
            DB::disableQueryLog();

            return $total;
        };
        $few = $count();
        $this->post(route('templates.starters'));
        $this->assertDatabaseCount('templates', 17);
        $this->assertSame($few, $count());
    }

    public function test_the_library_migration_will_not_roll_back_over_templates(): void
    {
        [, $tenant] = $this->shop('template-down-guard');
        $this->post(route('templates.store'), $this->input($this->category($tenant)))->assertSessionHasNoErrors();

        try {
            $this->libraryMigration()->down();
            $this->fail('The rollback should have stopped while templates exist.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('Template library records exist', $exception->getMessage());
        }

        foreach (['templates', 'template_versions', 'template_categories'] as $table) {
            $this->assertTrue(Schema::hasTable($table), $table.' must survive the refused rollback');
        }
    }

    public function test_the_library_migration_rolls_back_when_the_library_is_empty(): void
    {
        if (DB::getDriverName() !== 'sqlite') {
            $this->markTestSkipped('Dropping tables is only safe to test on SQLite.');
        }

        $this->libraryMigration()->down();

        foreach (['templates', 'template_versions', 'template_categories'] as $table) {
            $this->assertFalse(Schema::hasTable($table), $table.' should be gone after a rollback with no data');
        }
    }

    public function test_a_version_cannot_point_at_a_template_of_another_shop(): void
    {
        [, $tenant] = $this->shop('version-fk-one');
        $this->post(route('templates.store'), $this->input($this->category($tenant)))->assertSessionHasNoErrors();
        $template = DB::table('templates')->value('id');
        [, $other] = $this->shop('version-fk-two');

        $this->expectException(QueryException::class);
        DB::table('template_versions')->insert([
            'tenant_id' => $other, 'template_id' => $template, 'version' => 9, 'locale' => 'bn', 'field_schema' => '[]', 'layout_payload' => '{}',
        ]);
    }

    private function libraryMigration(): object
    {
        return require database_path('migrations/2026_12_23_120000_create_template_library_tables.php');
    }

    private function category(int $tenant): int
    {
        TemplateLibrary::ensureCategories($tenant);

        return (int) DB::table('template_categories')->where('tenant_id', $tenant)->where('code', 'letters')->value('id');
    }

    /** @return array<string, mixed> */
    private function input(int $category): array
    {
        return [
            'category_id' => $category, 'type' => 'letter', 'title_bn' => 'দোকানের চিঠি', 'title_en' => 'Shop letter', 'locale' => 'bn',
            'fields' => [
                ['key' => 'name', 'label' => 'নাম', 'type' => 'text', 'required' => true],
                ['key' => 'date', 'label' => 'তারিখ', 'type' => 'date', 'required' => false],
            ],
            'page' => 'a4', 'title' => 'চিঠি — {{name}}', 'title_align' => 'center', 'body' => "প্রিয় {{name}},\n\nতারিখ: {{date}}",
        ];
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
            'staff_limit' => 3, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(3),
            'terms_snapshot' => json_encode(['modules' => ['M08']]), 'created_at' => now(), 'updated_at' => now(),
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
}
