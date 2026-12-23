<?php

namespace Tests\Feature;

use App\Models\User;
use App\SitePages;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class SitePageTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_a_draft_is_hidden_until_it_is_published_and_hidden_again_when_unpublished(): void
    {
        $this->signedInManager();
        $store = route('admin.pages.store');

        $this->post($store, $this->page())->assertRedirect()->assertSessionHasNoErrors();
        $page = DB::table('site_pages')->firstOrFail();
        $this->assertSame(['platform', null, 'draft', null], [$page->scope_key, $page->tenant_id, $page->state, $page->published_at]);
        foreach (['bn', 'en'] as $locale) {
            $this->get(route('site.page', [$locale, 'terms']))->assertNotFound();
        }
        $this->assertNotContains('terms', SitePages::publishedSlugs());

        $this->put(route('admin.pages.update', $page->id), [...$this->page(), 'published' => true])->assertRedirect(route('admin.pages.edit', $page->id));
        $published = DB::table('site_pages')->find($page->id);
        $this->assertSame('published', $published->state);
        $this->assertNotNull($published->published_at);
        $this->get(route('site.page', ['bn', 'terms']))->assertOk()->assertSee('শর্তাবলী');
        $this->get(route('site.sitemap'))->assertSee(route('site.page', ['bn', 'terms']), false)->assertSee(route('site.page', ['en', 'terms']), false);
        $this->get(route('site.home', 'bn'))->assertSee('href="'.route('site.page', ['bn', 'terms']).'"', false);

        $this->put(route('admin.pages.update', $page->id), $this->page())->assertRedirect();
        $this->get(route('site.page', ['bn', 'terms']))->assertNotFound();
        $this->get(route('site.sitemap'))->assertDontSee(route('site.page', ['bn', 'terms']), false);
        $this->get(route('site.home', 'bn'))->assertDontSee('/page/terms', false);
        $this->assertSame($published->published_at, DB::table('site_pages')->find($page->id)->published_at);
    }

    public function test_page_text_is_shown_as_escaped_paragraphs_and_headings_with_the_right_metadata(): void
    {
        $this->signedInManager();
        $this->post(route('admin.pages.store'), [
            ...$this->page(), 'published' => true, 'title_en' => 'Terms <img src=x onerror=alert(1)>',
            'body_bn' => "## প্রথম ভাগ\n\nপ্রথম অনুচ্ছেদ <script>alert(1)</script>\nদ্বিতীয় লাইন\n\nদ্বিতীয় অনুচ্ছেদ ## নয় শিরোনাম",
            'body_en' => "## Part one\n\nFirst paragraph <b>not bold</b>", 'description_en' => 'English description "quoted"',
        ])->assertSessionHasNoErrors();

        $bangla = $this->get(route('site.page', ['bn', 'terms']))->assertOk()->assertSee('<html lang="bn">', false)
            ->assertSee('<article lang="bn"', false)->assertSee('<h2 class="pt-4 text-2xl font-bold text-slate-950">প্রথম ভাগ</h2>', false)
            ->assertSee('&lt;script&gt;alert(1)&lt;/script&gt;', false)->assertDontSee('<script>alert(1)', false)
            ->assertSee('<link rel="canonical" href="'.route('site.page', ['bn', 'terms']).'">', false)
            ->assertSee('<link rel="alternate" hreflang="en" href="'.route('site.page', ['en', 'terms']).'">', false);
        $this->assertSame(1, substr_count($bangla->getContent(), '<h1'));
        $this->assertSame(1, substr_count($bangla->getContent(), '<h2 class="pt-4'));

        $this->get(route('site.page', ['en', 'terms']))->assertOk()->assertSee('<article lang="en"', false)
            ->assertSee('<title>Terms &lt;img src=x onerror=alert(1)&gt; · ', false)->assertDontSee('<img src=x', false)
            ->assertSee('First paragraph &lt;b&gt;not bold&lt;/b&gt;', false)->assertSee('name="description" content="English description &quot;quoted&quot;"', false);
    }

    public function test_english_readers_see_the_bangla_text_when_there_is_no_english_text(): void
    {
        $this->signedInManager();
        $this->post(route('admin.pages.store'), [...$this->page(), 'published' => true, 'title_en' => null, 'body_en' => null])->assertSessionHasNoErrors();

        $this->get(route('site.page', ['en', 'terms']))->assertOk()->assertSee('<html lang="en">', false)->assertSee('<article lang="bn"', false)->assertSee('শর্তাবলী');
        $this->get(route('site.home', 'en'))->assertSee('শর্তাবলী');
        $this->assertStringContainsString('name="description" content="'.e(SitePages::view('terms', 'en')['description']).'"', $this->get(route('site.page', ['en', 'terms']))->getContent());
    }

    public function test_the_address_cannot_change_is_checked_and_stays_unique(): void
    {
        $this->signedInManager();
        $store = route('admin.pages.store');

        foreach (['two words', 'a_b', '-start', 'end-', 'double--dash', '', str_repeat('a', 121), 'ট'] as $bad) {
            $this->post($store, [...$this->page(), 'slug' => $bad])->assertSessionHasErrors('slug');
        }
        $this->post($store, [...$this->page(), 'slug' => '  UPPER-ok  '])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('site_pages', ['slug' => 'upper-ok']);
        $this->post($store, [...$this->page(), 'slug' => 'upper-ok'])->assertSessionHasErrors('slug');
        $id = DB::table('site_pages')->value('id');
        $this->put(route('admin.pages.update', $id), [...$this->page(), 'slug' => 'moved'])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('site_pages', ['id' => $id, 'slug' => 'upper-ok']);

        $this->post($store, [...$this->page(), 'title_bn' => ''])->assertSessionHasErrors('title_bn');
        $this->post($store, [...$this->page(), 'body_bn' => ''])->assertSessionHasErrors('body_bn');
        $this->post($store, [...$this->page(), 'body_bn' => str_repeat('a', 20001)])->assertSessionHasErrors('body_bn');
        $this->post($store, [...$this->page(), 'description_en' => str_repeat('a', 201)])->assertSessionHasErrors('description_en');
        $this->put(route('admin.pages.update', 999999), $this->page())->assertNotFound();
    }

    public function test_only_plan_managers_with_a_confirmed_second_factor_can_edit_pages(): void
    {
        $this->get(route('admin.pages.index'))->assertRedirect(route('login'));
        $this->actingAs(User::factory()->create());
        $this->get(route('admin.pages.index'))->assertForbidden();
        $this->post(route('admin.pages.store'), $this->page())->assertForbidden();

        [$reviewer] = $this->account(['platform_shop_reviewer' => true]);
        $this->actingAs($reviewer);
        $this->get(route('admin.pages.index'))->assertForbidden();
        $this->post(route('admin.pages.store'), $this->page())->assertForbidden();

        [$manager, $code] = $this->account(['platform_plan_manager' => true]);
        $this->actingAs($manager)->get(route('admin.pages.index'))->assertRedirect(route('admin.two-factor.show'));
        $this->post(route('admin.pages.store'), $this->page())->assertRedirect(route('admin.two-factor.show'));
        $this->assertSame(0, DB::table('site_pages')->count());

        $this->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])->assertRedirect();
        $this->actingAs($manager->fresh())->get(route('admin.pages.index'))->assertOk();
        $this->post(route('admin.pages.store'), $this->page())->assertRedirect();
        $this->assertSame(1, DB::table('site_pages')->count());
    }

    public function test_saves_are_audited_without_the_text_and_unchanged_saves_leave_no_trace(): void
    {
        $manager = $this->signedInManager();
        $this->post(route('admin.pages.store'), $this->page())->assertRedirect();
        $id = DB::table('site_pages')->value('id');
        $this->put(route('admin.pages.update', $id), $this->page())->assertRedirect();
        $this->put(route('admin.pages.update', $id), [...$this->page(), 'title_bn' => 'নতুন শিরোনাম', 'description_bn' => 'নতুন বিবরণ'])->assertRedirect();

        $events = DB::table('audit_logs')->where('subject_type', 'site_page')->orderBy('id')->get();
        $this->assertSame(['cms.page_created', 'cms.page_updated'], $events->pluck('event_code')->all());
        $this->assertSame([$manager->id, null], [$events[0]->user_id, $events[0]->tenant_id]);
        $this->assertEqualsCanonicalizing(['title_bn', 'seo'], json_decode($events[1]->changes, true)['fields']);
        $this->assertStringNotContainsString('শর্তাবলী', $events->pluck('changes')->implode(' '));

        $this->get(route('admin.pages.index'))->assertInertia(fn (AssertableInertia $page) => $page->component('PlatformPages')->has('pages.data', 1)
            ->where('remaining', SitePages::PAGE_LIMIT - 1));
        $this->get(route('admin.pages.edit', $id))->assertInertia(fn (AssertableInertia $page) => $page->where('page.slug', 'terms')->where('page.description_bn', 'নতুন বিবরণ')
            ->where('page.published', false));
    }

    public function test_the_page_limit_and_footer_limit_hold(): void
    {
        $this->signedInManager();
        $this->withoutMiddleware(ThrottleRequests::class);
        $now = now();
        for ($number = 1; $number <= SitePages::PAGE_LIMIT; $number++) {
            DB::table('site_pages')->insert([
                'scope_key' => 'platform', 'slug' => 'page-'.$number, 'title_bn' => 'পাতা '.$number, 'body_bn' => 'লেখা', 'state' => 'published',
                'published_at' => $now->copy()->addSeconds($number), 'created_at' => $now, 'updated_at' => $now,
            ]);
        }

        $this->post(route('admin.pages.store'), [...$this->page(), 'slug' => 'one-too-many'])->assertSessionHasErrors('title_bn');
        $this->assertSame(SitePages::PAGE_LIMIT, DB::table('site_pages')->count());
        $this->assertCount(SitePages::FOOTER_LIMIT, SitePages::footer('bn'));
        $this->assertSame('page-1', SitePages::footer('bn')[0]['slug']);
    }

    public function test_public_page_runs_a_fixed_number_of_queries(): void
    {
        $this->signedInManager();
        $this->post(route('admin.pages.store'), [...$this->page(), 'published' => true]);
        $count = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->get(route('site.page', ['bn', 'terms']))->assertOk();

            return count(DB::getQueryLog());
        };
        $before = $count();
        foreach (range(1, 6) as $number) {
            DB::table('site_pages')->insert([
                'scope_key' => 'platform', 'slug' => 'more-'.$number, 'title_bn' => 'আরও '.$number, 'body_bn' => 'লেখা', 'state' => 'published',
                'published_at' => now(), 'created_at' => now(), 'updated_at' => now(),
            ]);
        }

        $this->assertSame($before, $count());
        $this->assertLessThanOrEqual(4, $before);
    }

    private function signedInManager(): User
    {
        [$manager, $code] = $this->account(['platform_plan_manager' => true]);
        $this->actingAs($manager)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])->assertRedirect();
        $manager = $manager->fresh();
        $this->actingAs($manager);

        return $manager;
    }

    /**
     * @param  array<string, mixed>  $attributes
     * @return array{0: User, 1: string}
     */
    private function account(array $attributes): array
    {
        $authenticator = new Google2FA;
        $secret = $authenticator->generateSecretKey();

        return [User::factory()->create([...$attributes, 'two_factor_secret' => $secret]), $authenticator->getCurrentOtp($secret)];
    }

    /** @return array<string, mixed> */
    private function page(): array
    {
        return [
            'slug' => 'terms', 'title_bn' => 'শর্তাবলী', 'title_en' => 'Terms', 'body_bn' => "প্রথম অনুচ্ছেদ\n\nদ্বিতীয় অনুচ্ছেদ", 'body_en' => "First paragraph\n\nSecond paragraph",
            'description_bn' => null, 'description_en' => null, 'published' => false,
        ];
    }
}
