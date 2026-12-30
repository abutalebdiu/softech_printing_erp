<?php

namespace Tests\Feature;

use App\Models\User;
use App\PublicSite;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class PublicSiteTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_every_public_page_is_served_in_both_languages_with_its_own_metadata(): void
    {
        foreach (['bn', 'en'] as $locale) {
            $other = $locale === 'bn' ? 'en' : 'bn';
            foreach (['' => 'home', 'pricing' => 'pricing', 'help' => 'help'] as $page => $key) {
                $url = $page === '' ? route('site.home', $locale) : route('site.'.$page, $locale);
                $response = $this->get($url)->assertOk()
                    ->assertSee('<html lang="'.$locale.'">', false)
                    ->assertSee('<title>'.e(trans('site.'.$key.'.meta_title', [], $locale)).'</title>', false)
                    ->assertSee('<link rel="canonical" href="'.$url.'">', false)
                    ->assertSee('<link rel="alternate" hreflang="bn" href="'.PublicSite::url('bn', $page).'">', false)
                    ->assertSee('<link rel="alternate" hreflang="en" href="'.PublicSite::url('en', $page).'">', false)
                    ->assertSee('<link rel="alternate" hreflang="x-default" href="'.PublicSite::url('bn', $page).'">', false)
                    ->assertSee('<meta property="og:locale" content="'.($locale === 'bn' ? 'bn_BD' : 'en_US').'">', false)
                    ->assertSee('name="description" content="'.e(trans('site.'.$key.'.meta_description', [], $locale)).'"', false);

                $this->assertSame(1, substr_count($response->getContent(), '<h1'), $url.' needs exactly one h1');
                $this->assertStringContainsString($other === 'en' ? 'English' : 'বাংলা', $response->getContent());
            }
        }
    }

    public function test_the_root_address_follows_the_saved_language_and_points_search_engines_at_the_language_address(): void
    {
        $this->get(route('home'))->assertOk()->assertSee('<html lang="bn">', false)
            ->assertSee('<link rel="canonical" href="'.route('site.home', 'bn').'">', false);

        $this->withCookie('app_locale', 'en')->get(route('home'))->assertOk()->assertSee('<html lang="en">', false)
            ->assertSee('<link rel="canonical" href="'.route('site.home', 'en').'">', false);
    }

    public function test_an_address_with_a_language_wins_over_the_saved_language(): void
    {
        $this->withCookie('app_locale', 'en')->get(route('site.home', 'bn'))->assertSee('<html lang="bn">', false);
        $this->get(route('site.help', 'en'))->assertSee('<html lang="en">', false);
    }

    public function test_other_first_segments_are_not_taken_for_a_language(): void
    {
        $this->get('/fr')->assertNotFound();
        $this->get('/fr/pricing')->assertNotFound();
        $this->get(route('login'))->assertOk();
        $this->get(route('dashboard'))->assertRedirect(route('login'));
    }

    public function test_the_landing_page_opens_every_free_tool_and_offers_registration(): void
    {
        $page = $this->get(route('site.home', 'en'))->assertOk();
        foreach (PublicSite::tools() as $tool) {
            $page->assertSee('href="'.route($tool['route']).'"', false)->assertSee(trans('site.tools.'.$tool['key'].'.name', [], 'en'));
        }
        $page->assertSee('href="'.route('register').'"', false)->assertSee('href="'.route('login').'"', false);
        $this->assertCount(10, PublicSite::tools());
    }

    public function test_the_search_on_the_landing_page_knows_every_tool_by_its_bangla_and_english_name(): void
    {
        $page = $this->get(route('site.home', 'bn'))->assertOk();
        foreach (PublicSite::tools() as $tool) {
            $key = 'site.tools.'.$tool['key'].'.name';
            $page->assertSee('data-tool="'.mb_strtolower(trans($key, [], 'bn').' '.trans($key, [], 'en')).'"', false);
        }
    }

    public function test_the_landing_page_says_what_the_shop_does_and_how_to_reach_it(): void
    {
        foreach (['bn', 'en'] as $locale) {
            $page = $this->get(route('site.home', $locale))->assertOk()
                ->assertSee('id="services"', false)->assertSee('id="contact"', false)
                ->assertSee(trans('site.services.groups.0.title', [], $locale))
                ->assertSee(trans('site.services.price_lists.0.rows.0.price', [], $locale))
                ->assertSee(trans('site.contact.address', [], $locale));
            foreach (PublicSite::contactLinks() as $link) {
                $page->assertSee('href="'.e($link['href']).'"', false);
            }
        }
        $this->assertSame('tel:01711227317', PublicSite::dial(PublicSite::CONTACT['phones'][0]));
    }

    public function test_the_landing_page_shows_the_shop_in_the_visitors_language(): void
    {
        foreach (['bn', 'en'] as $locale) {
            $page = $this->get(route('site.home', $locale))->assertOk();
            foreach (['dashboard-'.$locale.'.webp', 'dashboard-'.$locale.'-phone.webp'] as $picture) {
                $this->assertFileExists(public_path('images/site/'.$picture));
                $page->assertSee('images/site/'.$picture, false);
            }
        }
    }

    public function test_a_signed_in_visitor_is_sent_to_the_workspace_instead_of_registration(): void
    {
        $this->actingAs(User::factory()->create());

        foreach (['', 'pricing', 'help'] as $page) {
            $url = $page === '' ? route('site.home', 'en') : route('site.'.$page, 'en');
            $this->get($url)->assertOk()->assertSee('href="'.route('dashboard').'"', false)
                ->assertDontSee('href="'.route('register').'"', false)->assertDontSee('href="'.route('login').'"', false);
        }
    }

    public function test_the_language_switch_returns_to_the_same_page_in_the_other_language(): void
    {
        $this->get(route('site.pricing', 'bn'))->assertSee('name="return_to" value="/en/pricing"', false)->assertSee('name="locale" value="en"', false);

        $this->put(route('language'), ['locale' => 'en', 'return_to' => '/en/pricing'])->assertRedirect(url('/en/pricing'))->assertCookie('app_locale', 'en');
    }

    public function test_structured_data_is_valid_and_matches_the_questions_shown_on_the_page(): void
    {
        foreach (['bn', 'en'] as $locale) {
            foreach (['' => PublicSite::FAQ_ON_HOME, 'help' => count(PublicSite::faq())] as $page => $shown) {
                $url = $page === '' ? route('site.home', $locale) : route('site.'.$page, $locale);
                $content = $this->get($url)->assertOk()->getContent();

                $this->assertSame($shown, substr_count($content, '<details class="group px-5 py-2">'), $url);
                preg_match_all('#<script type="application/ld\+json">(.*?)</script>#s', $content, $blocks);
                $schemas = array_map(fn (string $json): array => json_decode($json, true, flags: JSON_THROW_ON_ERROR), $blocks[1]);
                $types = array_column($schemas, '@type');
                $this->assertContains('WebSite', $types);
                $faq = $schemas[array_search('FAQPage', $types, true)];

                $this->assertCount($shown, $faq['mainEntity']);
                $this->assertSame('https://schema.org', $faq['@context']);
                $this->assertSame(
                    array_map(fn (array $item): string => $item['q'], PublicSite::faq($shown)),
                    array_column($faq['mainEntity'], 'name'),
                );
                $this->assertStringContainsString(e($faq['mainEntity'][0]['name']), $content);
            }
        }
    }

    public function test_pricing_lists_only_active_plans_in_the_visitors_language(): void
    {
        $retired = $this->plan('old', 'retired', '10.00');
        $this->plan('pro', 'active', '1250.50', trial: 14, modules: ['M12', 'M13']);
        $this->plan('mini', 'active', '300.00', storage: 2 * 1073741824);
        DB::table('plan_modules')->insert(['plan_id' => $retired, 'module_code' => 'M03', 'enabled' => true, 'created_at' => now(), 'updated_at' => now()]);

        $this->get(route('site.pricing', 'en'))->assertOk()
            ->assertSeeInOrder(['Mini en', '৳300.00', 'Pro en', '৳1250.50'])
            ->assertDontSee('Old en')->assertDontSee('Passport photo studio')
            ->assertSee('14-day free trial')->assertSee('30 days')->assertSee('2 GB')->assertSee('5 MB')
            ->assertSee('Customers and jobs')->assertSee('Sales and accounting');

        $this->get(route('site.pricing', 'bn'))->assertOk()
            ->assertSee('Mini bn')->assertSee('৩০০.০০')->assertSee('১২৫০.৫০')->assertSee('১৪ দিনের ফ্রি ট্রায়াল')->assertSee('৩০ দিন')->assertSee('২ GB')
            ->assertSee('গ্রাহক ও কাজ')->assertDontSee('Old bn');
    }

    public function test_a_part_that_is_not_built_is_marked_and_a_plan_without_storage_shows_none(): void
    {
        $this->plan('later', 'active', '100.00', storage: 0, modules: ['M12', 'M27']);

        $this->get(route('site.pricing', 'en'))->assertOk()->assertSee('Quotations and production (coming soon)')
            ->assertDontSee('Customers and jobs (coming soon)')->assertDontSee('0 MB')->assertDontSee('>Storage</dt>', false);
        $this->get(route('site.pricing', 'bn'))->assertOk()->assertSee('মূল্যপ্রস্তাব ও উৎপাদন (শিগগির আসছে)');
    }

    public function test_the_pages_list_only_the_facilities_some_published_plan_includes(): void
    {
        $retired = $this->plan('old', 'retired', '10.00');
        DB::table('plan_modules')->insert(['plan_id' => $retired, 'module_code' => 'M13', 'enabled' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->plan('jobs', 'active', '100.00', modules: ['M12']);

        foreach (['bn', 'en'] as $locale) {
            foreach (['site.home', 'site.pricing'] as $page) {
                $this->get(route($page, $locale))->assertOk()
                    ->assertSee(trans('site.facilities.groups.jobs.items.numbers', [], $locale))
                    ->assertDontSee(trans('site.facilities.groups.jobs.items.warning', [], $locale))
                    ->assertDontSee(trans('site.facilities.groups.billing.items.invoice', [], $locale))
                    ->assertDontSee(trans('site.facilities.groups.team.items.branches', [], $locale));
            }
        }
    }

    public function test_every_built_facility_has_its_words_in_both_languages_before_a_plan_is_published(): void
    {
        $groups = PublicSite::facilities();

        $this->assertNotEmpty($groups);
        foreach (['bn', 'en'] as $locale) {
            $page = $this->get(route('site.home', $locale))->assertOk()->assertSee('id="facilities"', false);
            foreach ($groups as $group) {
                foreach ($group['items'] as $item) {
                    $key = 'site.facilities.groups.'.$group['key'].'.items.'.$item;
                    $this->assertNotSame($key, trans($key, [], $locale));
                    $page->assertSee(trans($key, [], $locale));
                }
            }
        }
    }

    public function test_the_site_and_the_app_name_a_real_icon(): void
    {
        $this->assertSame("\x00\x00\x01\x00", substr((string) file_get_contents(public_path('favicon.ico')), 0, 4));
        $link = 'rel="icon" href="'.asset('favicon.ico').'"';
        $this->get(route('site.home', 'bn'))->assertSee($link, false);
        $this->withoutVite()->get(route('login'))->assertSee($link, false);
    }

    public function test_pricing_says_so_when_no_plan_is_published_yet(): void
    {
        $this->plan('old', 'retired', '10.00');

        $this->get(route('site.pricing', 'en'))->assertOk()->assertSee(trans('site.pricing.empty_title', [], 'en'))->assertDontSee('Old en');
        $this->get(route('site.home', 'en'))->assertOk()->assertDontSee('id="plans-title"', false);
    }

    public function test_the_landing_page_previews_at_most_three_plans_and_links_to_all_of_them(): void
    {
        foreach (range(1, 5) as $n) {
            $this->plan('p'.$n, 'active', (string) ($n * 100).'.00');
        }

        $this->get(route('site.home', 'en'))->assertOk()->assertSee('P1 en')->assertSee('P3 en')->assertDontSee('P4 en')
            ->assertSee('href="'.route('site.pricing', 'en').'"', false);
    }

    public function test_the_pages_use_the_same_number_of_queries_for_one_plan_or_many(): void
    {
        $this->plan('first', 'active', '100.00', modules: ['M12']);
        $count = function (string $url): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->get($url)->assertOk();
            $queries = count(DB::getQueryLog());
            DB::disableQueryLog();

            return $queries;
        };
        $one = [$count(route('site.pricing', 'en')), $count(route('site.home', 'en'))];

        foreach (range(1, 8) as $n) {
            $this->plan('more'.$n, 'active', (string) (200 + $n).'.00', modules: ['M12', 'M13', 'M14']);
        }

        $this->assertSame($one, [$count(route('site.pricing', 'en')), $count(route('site.home', 'en'))]);
    }

    public function test_the_sitemap_lists_each_page_with_its_twin_and_every_free_tool(): void
    {
        $response = $this->get(route('site.sitemap'))->assertOk()->assertHeader('Content-Type', 'application/xml; charset=UTF-8');
        $xml = simplexml_load_string($response->getContent());
        $this->assertNotFalse($xml);
        $xml->registerXPathNamespace('s', 'http://www.sitemaps.org/schemas/sitemap/0.9');
        $xml->registerXPathNamespace('x', 'http://www.w3.org/1999/xhtml');

        $locations = array_map('strval', $xml->xpath('//s:url/s:loc'));
        foreach (['bn', 'en'] as $locale) {
            foreach (['', 'pricing', 'help'] as $page) {
                $this->assertContains(PublicSite::url($locale, $page), $locations);
            }
        }
        foreach (PublicSite::toolUrls() as $url) {
            $this->assertContains($url, $locations);
        }
        $this->assertCount(count(array_unique($locations)), $locations, 'each address is listed once');
        $this->assertCount(2, $xml->xpath('//s:url[s:loc="'.route('site.pricing', 'bn').'"]/x:link'));
        $this->assertCount(2 * 3 + 10, $locations, 'two languages of three pages, plus the ten free tools');
        $this->assertSame(
            [route('site.pricing', 'bn'), route('site.pricing', 'en')],
            array_map('strval', $xml->xpath('//s:url[s:loc="'.route('site.pricing', 'en').'"]/x:link/@href')),
        );
    }

    public function test_robots_keeps_crawlers_out_of_private_areas_and_points_at_the_sitemap(): void
    {
        $this->get(route('site.robots'))->assertOk()->assertHeader('Content-Type', 'text/plain; charset=UTF-8')
            ->assertSee('Sitemap: '.route('site.sitemap'), false)
            ->assertSee('Disallow: /app', false)->assertSee('Disallow: /admin', false)->assertSee('Disallow: /receive/', false)
            ->assertDontSee('Disallow: /bn')->assertDontSee('Disallow: /tools');
    }

    /** @param list<string> $modules */
    private function plan(string $code, string $status, string $price, int $trial = 0, int $storage = 5242880, array $modules = []): int
    {
        $id = DB::table('plans')->insertGetId([
            'code' => $code, 'name_bn' => ucfirst($code).' bn', 'name_en' => ucfirst($code).' en', 'price' => $price, 'term_days' => 30,
            'trial_days' => $trial, 'branch_limit' => 2, 'staff_limit' => 5, 'storage_bytes' => $storage, 'status' => $status,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        foreach ($modules as $module) {
            DB::table('plan_modules')->insert(['plan_id' => $id, 'module_code' => $module, 'enabled' => true, 'created_at' => now(), 'updated_at' => now()]);
        }

        return $id;
    }
}
