<?php

namespace Tests\Feature;

use App\DeskTool;
use App\MemoDesigns;
use App\Models\User;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

/**
 * The desk and press tools. They work in the browser and are tested in resources/js; these tests cover who can open
 * each one and the memo designs a shop keeps on the server.
 */
class DeskToolTest extends TestCase
{
    use LazilyRefreshDatabase;

    /** The menu's name for each tool's link. */
    private const MENU = [
        'pdf-form' => 'pdfForm', 'age' => 'ageCalculator', 'bulk-cards' => 'bulkCards', 'memo-book' => 'memoBook',
        'photo-sheet' => 'photoSheet', 'card-sheet' => 'cardSheet', 'booklet' => 'booklet', 'poster' => 'poster',
    ];

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_every_tool_asks_a_guest_to_sign_in(): void
    {
        foreach (DeskTool::cases() as $tool) {
            $this->get(route($tool->route()))->assertRedirect(route('login'));
        }
    }

    public function test_each_tool_opens_only_with_its_module_and_is_then_in_the_menu(): void
    {
        [$tenant, $branch] = $this->shop('desk-shop', []);

        foreach (DeskTool::cases() as $tool) {
            $url = route($tool->route());
            $menu = 'shopMenu.urls.'.self::MENU[$tool->value];
            $this->modules($tenant, []);
            $this->flushSession()->get($url)->assertNotFound();
            $this->withSession(['workspace_branch' => $branch])->get($url)->assertForbidden();
            $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where($menu, null));

            $this->modules($tenant, [$tool->module()]);
            $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
                ->component($tool->page(), shouldExist: false)->where('shop.name_bn', 'পরীক্ষার দোকান'));
            $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where($menu, $url));
        }
    }

    public function test_the_photo_and_memo_pages_get_what_they_need(): void
    {
        [, $branch] = $this->shop('desk-props', ['M08', 'M24']);
        $this->withSession(['workspace_branch' => $branch]);

        $this->get(route('photo-sheet.studio'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('segmentationBase', asset('segmentation')));
        $this->get(route('memo-book.studio'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('designs', [])->where('designsUrl', route('memo-book.designs.store')));
    }

    public function test_a_role_without_document_tools_cannot_open_them_or_save_a_design(): void
    {
        [$tenant, $branch] = $this->shop('desk-operator', ['M08']);
        [$other, $otherBranch] = $this->shop('desk-cashier', ['M08']);
        $staff = User::factory()->create();
        $this->addStaff($staff, $tenant, $branch, 'operator');
        $this->addStaff($staff, $other, $otherBranch, 'cashier');
        $page = route('memo-book.studio');

        $this->actingAs($staff)->withSession(['workspace_branch' => $branch])->get($page)->assertOk();
        $this->withSession(['workspace_branch' => $otherBranch])->get($page)->assertForbidden();
        $this->post(route('memo-book.designs.store'), ['name' => 'দৈনিক', 'design' => $this->design()])->assertForbidden();
        $this->assertDatabaseCount('memo_designs', 0);
    }

    public function test_a_design_is_saved_replaced_by_the_same_name_and_deleted(): void
    {
        [$tenant, $branch] = $this->shop('memo-shop', ['M08']);
        $this->withSession(['workspace_branch' => $branch]);
        $store = route('memo-book.designs.store');
        $page = route('memo-book.studio');

        $this->post($store, ['name' => 'দৈনিক মেমো', 'design' => $this->design()])->assertRedirect($page)->assertSessionHas('status');
        $this->post($store, ['name' => 'দৈনিক মেমো', 'design' => $this->design(['rows' => 16])])->assertRedirect($page);
        $this->assertDatabaseCount('memo_designs', 1);
        $id = (int) DB::table('memo_designs')->where('tenant_id', $tenant)->value('id');
        $this->get($page)->assertInertia(fn (AssertableInertia $inertia) => $inertia
            ->has('designs', 1)->where('designs.0.id', $id)->where('designs.0.name', 'দৈনিক মেমো')
            ->where('designs.0.design.rows', 16)->where('designs.0.design.shop.name', 'ডেমো স্টোর')->where('designs.0.design.shop.tagline', null));

        $this->delete(route('memo-book.designs.destroy', $id))->assertRedirect($page);
        $this->assertDatabaseCount('memo_designs', 0);
        $this->assertSame(2, DB::table('audit_logs')->where('tenant_id', $tenant)->where('event_code', 'memo_design.saved')->count());
        $this->assertSame(1, DB::table('audit_logs')->where('tenant_id', $tenant)->where('event_code', 'memo_design.deleted')->count());
    }

    public function test_one_shop_cannot_see_or_delete_another_shops_design(): void
    {
        [, $branch] = $this->shop('memo-first', ['M08']);
        $this->withSession(['workspace_branch' => $branch])
            ->post(route('memo-book.designs.store'), ['name' => 'প্রথম', 'design' => $this->design()])->assertRedirect();
        $id = (int) DB::table('memo_designs')->value('id');

        [, $otherBranch] = $this->shop('memo-second', ['M08']);
        $this->withSession(['workspace_branch' => $otherBranch]);
        $this->get(route('memo-book.studio'))->assertInertia(fn (AssertableInertia $page) => $page->where('designs', []));
        $this->delete(route('memo-book.designs.destroy', $id))->assertNotFound();
        $this->assertDatabaseHas('memo_designs', ['id' => $id]);
    }

    public function test_a_design_outside_the_limits_is_refused(): void
    {
        [, $branch] = $this->shop('memo-limits', ['M08']);
        $this->withSession(['workspace_branch' => $branch]);
        $store = route('memo-book.designs.store');

        foreach ([
            'design.shop.name' => ['shop' => ['name' => '']],
            'design.rows' => ['rows' => 40],
            'design.color' => ['color' => 'red'],
            'design.style' => ['style' => 'gold'],
            'design.logo' => ['logo' => 'https://example.com/logo.png'],
            'design.leaves' => ['leaves' => 5],
            'design' => ['extra' => 'x'],
        ] as $field => $change) {
            $this->post($store, ['name' => 'ভুল', 'design' => $this->design($change)])->assertSessionHasErrors($field);
        }
        $this->post($store, ['design' => $this->design()])->assertSessionHasErrors('name');
        $this->assertDatabaseCount('memo_designs', 0);

        $logo = 'data:image/png;base64,iVBORw0KGgo=';
        $this->post($store, ['name' => 'লোগোসহ', 'design' => $this->design(['logo' => $logo])])->assertSessionHasNoErrors();
        $this->assertSame($logo, json_decode(DB::table('memo_designs')->value('design'), true)['logo']);
    }

    public function test_a_shop_keeps_a_limited_number_of_designs_but_can_still_replace_one(): void
    {
        [$tenant, $branch] = $this->shop('memo-many', ['M08']);
        DB::table('memo_designs')->insert(array_map(fn (int $number): array => [
            'tenant_id' => $tenant, 'name' => 'ডিজাইন '.$number, 'design' => '{}', 'created_at' => now(), 'updated_at' => now(),
        ], range(1, MemoDesigns::LIMIT)));
        $this->withSession(['workspace_branch' => $branch]);
        $store = route('memo-book.designs.store');

        $this->post($store, ['name' => 'আরেকটি', 'design' => $this->design()])->assertSessionHasErrors('name');
        $this->post($store, ['name' => 'ডিজাইন 1', 'design' => $this->design()])->assertSessionHasNoErrors();
        $this->assertDatabaseCount('memo_designs', MemoDesigns::LIMIT);
    }

    public function test_an_ended_term_cannot_save_a_design(): void
    {
        [$tenant, $branch] = $this->shop('memo-ended', ['M08']);
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()]);

        $this->withSession(['workspace_branch' => $branch])
            ->post(route('memo-book.designs.store'), ['name' => 'দেরি', 'design' => $this->design()])->assertForbidden();
        $this->assertDatabaseCount('memo_designs', 0);
    }

    /**
     * @param  array<string, mixed>  $changes
     * @return array<string, mixed>
     */
    private function design(array $changes = []): array
    {
        return [
            'shop' => ['name' => 'ডেমো স্টোর', 'tagline' => '', 'owner' => '', 'address' => 'সদর', 'phone' => '', 'note' => ''],
            'style' => 'classic', 'kind' => 'memo', 'rows' => 12, 'rate' => true, 'words' => true, 'color' => '#174ea6', 'size' => 'a5', 'logo' => null,
            'serial' => 1, 'leaves' => 100, 'books' => 5, 'copies' => 2,
            ...$changes,
        ];
    }

    /** @param list<string> $modules */
    private function modules(int $tenant, array $modules): void
    {
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => $modules])]);
    }

    /**
     * @param  list<string>  $modules
     * @return array{int, int}
     */
    private function shop(string $slug, array $modules): array
    {
        $this->actingAs(User::factory()->create())->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertRedirect();
        $tenant = (int) DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = (int) DB::table('branches')->where('tenant_id', $tenant)->value('id');
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00', 'term_days' => 30,
            'branch_limit' => 1, 'staff_limit' => 2, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDay(),
            'terms_snapshot' => json_encode(['modules' => $modules]), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return [$tenant, $branch];
    }

    private function addStaff(User $user, int $tenant, int $branch, string $role): void
    {
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'user_id' => $user->id, 'branch_id' => $branch, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);
    }
}
