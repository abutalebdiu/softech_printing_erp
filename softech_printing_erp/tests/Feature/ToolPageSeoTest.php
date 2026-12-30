<?php

namespace Tests\Feature;

use App\Models\User;
use App\PublicSite;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class ToolPageSeoTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_every_free_tool_page_says_what_it_is_before_any_script_runs(): void
    {
        foreach (['bn', 'en'] as $locale) {
            app()->setLocale($locale);

            foreach (PublicSite::tools() as $tool) {
                $name = trans('site.tools.'.$tool['key'].'.name', [], $locale);
                $text = trans('site.tools.'.$tool['key'].'.text', [], $locale);
                $url = route($tool['route']);

                $response = $this->withCookie('app_locale', $locale)->get($url)->assertOk()
                    ->assertSee('<html lang="'.$locale.'">', false)
                    ->assertSee('<title>'.e(trans('site.tools.meta_title', ['name' => $name, 'brand' => trans('site.brand', [], $locale)], $locale)).'</title>', false)
                    ->assertSee('<link rel="canonical" href="'.$url.'">', false)
                    ->assertSee('<meta property="og:locale" content="'.($locale === 'bn' ? 'bn_BD' : 'en_US').'">', false)
                    ->assertSee('<meta property="og:url" content="'.$url.'">', false)
                    ->assertSee('<noscript>', false)
                    ->assertSee('<h1>'.e($name).'</h1>', false)
                    ->assertSee(e(trans('site.tools.needs_script', [], $locale)), false);

                $this->assertStringContainsString('name="description" content="'.e($text), $response->getContent(), $url.' needs a description');
                $this->assertSame(1, substr_count($response->getContent(), '<title>'), $url.' needs exactly one title');

                preg_match('#<script type="application/ld\+json">(.*?)</script>#s', $response->getContent(), $found);
                $schema = json_decode($found[1] ?? '', true, flags: JSON_THROW_ON_ERROR);
                $this->assertSame('WebApplication', $schema['@type']);
                $this->assertSame($url, $schema['url']);
                $this->assertSame($name, $schema['name']);
            }
        }
    }

    public function test_the_public_header_and_footer_data_goes_to_the_free_tool_and_account_pages(): void
    {
        $this->withCookie('app_locale', 'en')->get(route('pdf.free'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('site.brand', 'Jaman Dot Com')
            ->where('site.home', route('site.home', 'en'))
            ->has('site.tools', count(PublicSite::tools()))
            ->where('site.account.0.href', route('login'))
            ->has('site.links')
            ->where('site.contacts.0.href', 'tel:01711227317')
            ->has('site.hours', 2)
            ->where('site.copyright', fn (string $copyright) => str_contains($copyright, (string) date('Y'))));

        $this->get(route('login'))->assertInertia(fn (AssertableInertia $page) => $page->where('site.brand', 'Jaman Dot Com'));
        $this->get(route('register'))->assertInertia(fn (AssertableInertia $page) => $page->where('site.brand', 'Jaman Dot Com'));
        $this->get(route('site.home', 'en'))->assertOk()->assertDontSee('data-page=', false);

        $user = User::factory()->create();
        $this->actingAs($user)->withCookie('app_locale', 'en')->get(route('pdf.free'))
            ->assertInertia(fn (AssertableInertia $page) => $page->where('site.account.0.href', route('dashboard')));
        // The pages of a workspace keep their own frame.
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('site', null));
    }

    public function test_app_pages_and_private_pages_get_no_search_tags_of_their_own(): void
    {
        $this->get(route('login'))->assertOk()->assertDontSee('<link rel="canonical"', false)->assertDontSee('<noscript>', false);
    }
}
