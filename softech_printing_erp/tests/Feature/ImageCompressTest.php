<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

/**
 * FR-36-03. The pictures are made smaller in the browser and tested in resources/js/compress/compress.test.ts. This test
 * covers the page: public, in both languages, listed on the public site, and nothing to post to.
 */
class ImageCompressTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_the_tool_is_free_for_guests_in_both_languages_and_listed_on_the_public_site(): void
    {
        $url = route('compress.free');
        $this->get(route('home'))->assertSee($url);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page->component('ImageCompress', shouldExist: false)->where('locale', 'bn'));
        $this->withCookie('app_locale', 'en')->get($url)->assertInertia(fn (AssertableInertia $page) => $page->where('locale', 'en'));
        $this->post($url)->assertMethodNotAllowed();
        $this->get(route('site.sitemap'))->assertSee($url, false);
        $this->get(route('site.help', 'en'))->assertSee($url, false);
    }
}
