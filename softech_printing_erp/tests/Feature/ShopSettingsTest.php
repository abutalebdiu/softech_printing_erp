<?php

namespace Tests\Feature;

use App\Models\User;
use App\ShopSettings;
use App\TenantRoles;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class ShopSettingsTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_owner_saves_profile_colour_hours_and_cards_and_only_names_the_changed_parts_in_the_log(): void
    {
        $this->withoutVite();
        [$owner, $tenant, $branch] = $this->shop('profile-shop');
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $url = route('manage.settings.update', 'profile-shop');

        $this->get(route('manage.settings.edit', 'profile-shop'))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('ShopSettings')->where('settings.color', 'blue')->where('settings.show_hours', false)
            ->where('settings.hours.fri.closed', true)->where('settings.cards', ShopSettings::CARDS)
            ->where('suggestedCards', ShopSettings::suggestedCardsByType())->has('starter', 5));

        $this->put($url, [...$this->input(), 'tenant_id' => 999, 'status' => 'suspended'])
            ->assertRedirect(route('manage.settings.edit', 'profile-shop'))->assertSessionHasNoErrors();

        $row = DB::table('tenants')->where('id', $tenant)->first();
        $this->assertSame('active', $row->status);
        $this->assertSame('নতুন নাম', $row->name_bn);
        $this->assertSame('computer_shop', $row->business_type);
        $settings = json_decode($row->settings, true);
        $this->assertSame('01711000000', $settings['profile']['phone']);
        $this->assertSame('green', $settings['branding']['color']);
        $this->assertSame(['idCopy', 'counter'], $settings['dashboard']['cards']);
        $this->assertSame(['open' => '09:00', 'close' => '21:00'], $settings['hours']['sat']);
        $this->assertNull($settings['hours']['fri']);
        $audit = DB::table('audit_logs')->where('event_code', 'shop.settings_updated')->where('tenant_id', $tenant)->firstOrFail();
        $this->assertSame($owner->id, $audit->user_id);
        $this->assertEqualsCanonicalizing(['name_bn', 'name_en', 'business_type', 'profile', 'branding', 'hours', 'dashboard'], json_decode($audit->changes, true)['fields']);
        $this->assertStringNotContainsString('01711000000', $audit->changes);

        $this->put($url, $this->input())->assertRedirect();
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'shop.settings_updated')->count());

        $this->put($url, [...$this->input(), 'show_hours' => false, 'phone' => null])->assertRedirect();
        $settings = json_decode(DB::table('tenants')->where('id', $tenant)->value('settings'), true);
        $this->assertNull($settings['hours']);
        $this->assertNull($settings['profile']['phone']);
    }

    public function test_invalid_settings_are_refused_with_field_errors(): void
    {
        [$owner, , $branch] = $this->shop('invalid-shop');
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $url = route('manage.settings.update', 'invalid-shop');
        $closing = fn (array $hours): array => [...$this->input(), 'hours' => [...$this->input()['hours'], 'sat' => $hours]];

        $this->put($url, $closing(['closed' => false, 'open' => '18:00', 'close' => '09:00']))->assertSessionHasErrors('hours.sat.close');
        $this->put($url, $closing(['closed' => false, 'open' => '9am', 'close' => '21:00']))->assertSessionHasErrors('hours.sat.open');
        $this->put($url, [...$this->input(), 'cards' => []])->assertSessionHasErrors('cards');
        $this->put($url, [...$this->input(), 'cards' => ['newJob', 'newJob']])->assertSessionHasErrors('cards.1');
        $this->put($url, [...$this->input(), 'cards' => ['hack']])->assertSessionHasErrors('cards.0');
        $this->put($url, [...$this->input(), 'color' => 'pink'])->assertSessionHasErrors('color');
        $this->put($url, [...$this->input(), 'business_type' => 'bank'])->assertSessionHasErrors('business_type');
        $this->put($url, [...$this->input(), 'email' => 'not-an-email', 'phone' => 'call me'])->assertSessionHasErrors(['email', 'phone']);
        $this->put($url, [...$this->input(), 'name_bn' => ''])->assertSessionHasErrors('name_bn');
        $this->put($url, [...$this->input(), 'show_hours' => false, 'hours' => ['sat' => 'bad']])->assertSessionHasNoErrors();
        $this->assertDatabaseMissing('audit_logs', ['event_code' => 'shop.settings_updated', 'changes' => '{"fields":["name_bn"]}']);
    }

    public function test_only_the_owner_of_this_shop_can_open_or_change_the_settings(): void
    {
        $this->withoutVite();
        [$owner, $tenant, $main] = $this->shop('guarded-shop');
        [, $otherTenant, $otherMain] = $this->shop('other-shop');
        $manager = User::factory()->create();
        $this->employee($tenant, $manager, null, 'manager');
        $edit = route('manage.settings.edit', 'guarded-shop');

        $this->actingAs($manager)->withSession(['workspace_branch' => $main]);
        $this->get($edit)->assertForbidden();
        $this->put(route('manage.settings.update', 'guarded-shop'), $this->input())->assertForbidden();
        $this->post(route('manage.settings.logo', 'guarded-shop'), ['logo' => UploadedFile::fake()->image('logo.png')])->assertForbidden();
        $this->delete(route('manage.settings.logo.remove', 'guarded-shop'))->assertForbidden();
        $this->post(route('manage.settings.starter', 'guarded-shop'))->assertForbidden();
        $this->get(route('manage.branches.index', 'guarded-shop'))->assertInertia(fn (AssertableInertia $page) => $page->where('settingsUrl', null));

        $this->actingAs($owner)->withSession(['workspace_branch' => $main])->get(route('manage.settings.edit', 'other-shop'))->assertNotFound();
        $this->put(route('manage.settings.update', 'other-shop'), $this->input())->assertNotFound();
        $this->assertNull(DB::table('tenants')->where('id', $otherTenant)->value('settings'));
        $this->get(route('manage.branches.index', 'guarded-shop'))->assertInertia(fn (AssertableInertia $page) => $page->where('settingsUrl', $edit));
        $this->assertNotSame($otherMain, $main);
    }

    public function test_a_shop_without_the_management_module_cannot_open_the_settings(): void
    {
        [$owner, $tenant, $branch] = $this->shop('no-module-shop');
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M03']])]);

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->get(route('manage.settings.edit', 'no-module-shop'))->assertForbidden();
    }

    public function test_logo_is_stored_small_replaced_removed_and_shown_only_to_shop_members(): void
    {
        $this->withoutVite();
        Storage::fake(ShopSettings::LOGO_DISK);
        [$owner, $tenant, $branch] = $this->shop('logo-shop');
        $this->shop('logo-other', User::factory()->create());
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $upload = route('manage.settings.logo', 'logo-shop');
        $edit = route('manage.settings.edit', 'logo-shop');

        $this->post($upload, ['logo' => UploadedFile::fake()->image('big.jpg', 1200, 600)])->assertRedirect($edit)->assertSessionHasNoErrors();
        $file = DB::table('files')->where('tenant_id', $tenant)->firstOrFail();
        $this->assertNull($file->upload_session_id);
        $this->assertSame('image/png', $file->mime);
        Storage::disk(ShopSettings::LOGO_DISK)->assertExists($file->storage_key);
        $size = getimagesizefromstring(Storage::disk(ShopSettings::LOGO_DISK)->get($file->storage_key));
        $this->assertSame([256, 128], [$size[0], $size[1]]);
        $this->assertSame($file->id, json_decode(DB::table('tenants')->where('id', $tenant)->value('settings'), true)['branding']['logo_file_id']);

        $this->get(route('manage.logo', 'logo-shop'))->assertOk()->assertHeader('Content-Type', 'image/png')->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->get($edit)->assertInertia(fn (AssertableInertia $page) => $page->where('logoUrl', route('manage.logo', 'logo-shop').'?v='.$file->id));

        $this->post($upload, ['logo' => UploadedFile::fake()->image('small.png', 40, 40)])->assertRedirect($edit);
        $this->assertSame(1, DB::table('files')->where('tenant_id', $tenant)->count());
        Storage::disk(ShopSettings::LOGO_DISK)->assertMissing($file->storage_key);
        $second = DB::table('files')->where('tenant_id', $tenant)->firstOrFail();
        $this->assertSame([40, 40], array_slice(getimagesizefromstring(Storage::disk(ShopSettings::LOGO_DISK)->get($second->storage_key)), 0, 2));

        $this->get(route('manage.logo', 'logo-other'))->assertNotFound();
        $this->actingAs(User::factory()->create())->get(route('manage.logo', 'logo-shop'))->assertNotFound();

        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->delete(route('manage.settings.logo.remove', 'logo-shop'))->assertRedirect($edit);
        $this->assertSame(0, DB::table('files')->where('tenant_id', $tenant)->count());
        Storage::disk(ShopSettings::LOGO_DISK)->assertMissing($second->storage_key);
        $this->get(route('manage.logo', 'logo-shop'))->assertNotFound();
        $this->assertSame(['shop.logo_changed', 'shop.logo_changed', 'shop.logo_removed'], DB::table('audit_logs')->where('tenant_id', $tenant)
            ->where('event_code', 'like', 'shop.logo%')->orderBy('id')->pluck('event_code')->all());
    }

    public function test_logo_upload_refuses_scripts_text_and_huge_pictures(): void
    {
        Storage::fake(ShopSettings::LOGO_DISK);
        [$owner, $tenant, $branch] = $this->shop('bad-logo-shop');
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $upload = route('manage.settings.logo', 'bad-logo-shop');

        $this->post($upload, ['logo' => UploadedFile::fake()->createWithContent('logo.svg', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')])
            ->assertSessionHasErrors('logo');
        $this->post($upload, ['logo' => UploadedFile::fake()->createWithContent('logo.png', 'not a picture')])->assertSessionHasErrors('logo');
        $this->post($upload, ['logo' => UploadedFile::fake()->image('wide.png', 4100, 50)])->assertSessionHasErrors('logo');
        $this->post($upload, [])->assertSessionHasErrors('logo');
        $this->assertSame(0, DB::table('files')->where('tenant_id', $tenant)->count());
        $this->assertSame([], Storage::disk(ShopSettings::LOGO_DISK)->allFiles());
    }

    public function test_starter_categories_are_added_once_without_prices_and_never_overwrite_existing_ones(): void
    {
        [$owner, $tenant, $branch] = $this->shop('starter-shop');
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $now = now();
        DB::table('service_categories')->insert([
            'tenant_id' => $tenant, 'code' => 'lamination', 'name_bn' => 'আমার ল্যামিনেশন', 'sort_order' => 70, 'active' => true, 'archived_at' => $now, 'created_at' => $now, 'updated_at' => $now,
        ]);
        $url = route('manage.settings.starter', 'starter-shop');
        $edit = route('manage.settings.edit', 'starter-shop');

        $this->post($url)->assertRedirect($edit);
        $this->assertSame(['design', 'lamination', 'passport-photo', 'photo-frame', 'photo-print'], DB::table('service_categories')->where('tenant_id', $tenant)->orderBy('code')->pluck('code')->all());
        $this->assertSame('আমার ল্যামিনেশন', DB::table('service_categories')->where('tenant_id', $tenant)->where('code', 'lamination')->value('name_bn'));
        $this->assertNotNull(DB::table('service_categories')->where('tenant_id', $tenant)->where('code', 'lamination')->value('archived_at'));
        $this->assertSame(0, DB::table('services')->where('tenant_id', $tenant)->count());
        $this->assertSame(4, collect(json_decode(DB::table('audit_logs')->where('event_code', 'shop.starter_categories_added')->value('changes'), true)['codes'])->count());

        $this->post($url)->assertRedirect($edit)->assertSessionHas('status', __('shop_management.starter_none'));
        $this->assertSame(5, DB::table('service_categories')->where('tenant_id', $tenant)->count());
        $this->assertSame(1, DB::table('audit_logs')->where('event_code', 'shop.starter_categories_added')->count());

        DB::table('tenants')->where('id', $tenant)->update(['business_type' => 'printing_press']);
        $this->post($url)->assertRedirect($edit);
        $this->assertDatabaseHas('service_categories', ['tenant_id' => $tenant, 'code' => 'banner']);
        $this->assertDatabaseHas('service_categories', ['tenant_id' => $tenant, 'code' => 'offset-print']);
    }

    public function test_workspace_shows_the_saved_cards_logo_and_open_state_and_stays_plain_without_settings(): void
    {
        $this->withoutVite();
        Storage::fake(ShopSettings::LOGO_DISK);
        [$owner, , $branch] = $this->shop('band-shop');
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);

        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopOverview', null)
            ->where('shopMenu.urls.shopSettings', route('manage.settings.edit', 'band-shop')));

        $this->put(route('manage.settings.update', 'band-shop'), $this->input())->assertRedirect();
        $this->post(route('manage.settings.logo', 'band-shop'), ['logo' => UploadedFile::fake()->image('logo.png', 80, 80)])->assertRedirect();
        $fileId = DB::table('files')->value('id');
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopOverview.color', 'green')
            ->where('shopOverview.cards', ['idCopy', 'counter'])->where('shopOverview.phone', '01711000000')
            ->where('shopOverview.logoUrl', route('manage.logo', 'band-shop').'?v='.$fileId)->has('shopOverview.hours.state'));
    }

    public function test_open_state_follows_bangladesh_time_not_the_server_clock(): void
    {
        $hours = ['sat' => ['open' => '09:00', 'close' => '20:00'], 'sun' => ['open' => '10:00', 'close' => '18:30'], 'mon' => null,
            'tue' => null, 'wed' => null, 'thu' => null, 'fri' => null];
        $at = fn (string $time): array => ShopSettings::openState($hours, CarbonImmutable::parse($time));

        $this->assertSame(['state' => 'open', 'open' => '09:00', 'close' => '20:00'], $at('2026-12-19 10:00:00 +06:00'));
        $this->assertSame('closed', $at('2026-12-19 08:59:00 +06:00')['state']);
        $this->assertSame('closed', $at('2026-12-19 20:00:00 +06:00')['state']);
        $this->assertSame('open', $at('2026-12-19 19:59:00 +06:00')['state']);
        $this->assertSame('open', $at('2026-12-19 04:00:00 UTC')['state']);
        $this->assertSame('closed', $at('2026-12-19 15:00:00 UTC')['state']);
        $this->assertSame('open', $at('2026-12-20 12:00:00 +06:00')['state']);
        $this->assertSame(['state' => 'closed', 'open' => null, 'close' => null], $at('2026-12-21 12:00:00 +06:00'));
        $this->assertSame(['state' => 'closed', 'open' => null, 'close' => null], $at('2026-12-25 12:00:00 +06:00'));
        $this->assertSame(['state' => 'closed', 'open' => '10:00', 'close' => '18:30'], $at('2026-12-19 22:30:00 -04:00'));
    }

    public function test_settings_and_workspace_pages_run_a_fixed_number_of_queries(): void
    {
        $this->withoutVite();
        [$owner, , $branch] = $this->shop('count-shop');
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch]);
        $this->put(route('manage.settings.update', 'count-shop'), $this->input());

        $count = function (string $url): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->get($url)->assertOk();

            return count(DB::getQueryLog());
        };
        // One of these nine is the voter slip authorization lookup (M09), which decides whether the menu shows that page.
        $this->assertLessThanOrEqual(9, $count(route('dashboard')));
        // Every shop page now also builds the shared menu (shop, plan and role lookups), so a page costs the same nine at most.
        $this->assertLessThanOrEqual(9, $count(route('manage.settings.edit', 'count-shop')));
        DB::table('service_categories')->insert([
            'tenant_id' => DB::table('tenants')->where('slug', 'count-shop')->value('id'), 'code' => 'extra', 'name_bn' => 'অতিরিক্ত', 'sort_order' => 1,
            'active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->assertLessThanOrEqual(9, $count(route('manage.settings.edit', 'count-shop')));
    }

    /** @return array<string, mixed> */
    private function input(): array
    {
        $day = ['closed' => false, 'open' => '09:00', 'close' => '21:00'];

        return [
            'name_bn' => 'নতুন নাম', 'name_en' => 'New Name', 'business_type' => 'computer_shop', 'phone' => '01711000000', 'email' => 'shop@example.test',
            'address_bn' => 'মিরপুর, ঢাকা', 'address_en' => 'Mirpur, Dhaka', 'color' => 'green', 'cards' => ['idCopy', 'counter'], 'show_hours' => true,
            'hours' => ['sat' => $day, 'sun' => $day, 'mon' => $day, 'tue' => $day, 'wed' => $day, 'thu' => $day, 'fri' => ['closed' => true, 'open' => '09:00', 'close' => '21:00']],
        ];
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
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00',
            'term_days' => 30, 'branch_limit' => 10, 'staff_limit' => 10, 'storage_bytes' => 0,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active',
            'starts_at' => now()->subDay(), 'ends_at' => now()->addDay(), 'created_at' => now(), 'updated_at' => now(),
            'terms_snapshot' => json_encode(['modules' => ['M02'], 'staff_limit' => 4, 'branch_limit' => 2]),
        ]);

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
