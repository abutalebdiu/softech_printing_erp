<?php

namespace App\Http\Controllers;

use App\PublicSite;
use App\SitePages;
use Illuminate\Contracts\View\View;
use Illuminate\Http\Response;

class PublicSiteController extends Controller
{
    /** `/` shows the landing page in the visitor's saved language; `/bn` and `/en` pin it. */
    public function home(?string $locale = null): View
    {
        $locale = $this->locale($locale);
        $faq = PublicSite::faq(PublicSite::FAQ_ON_HOME);

        return view('site.home', [
            'locale' => $locale,
            'tools' => PublicSite::tools(),
            'plans' => PublicSite::plans($locale, PublicSite::PLANS_ON_HOME),
            'facilities' => PublicSite::facilities(),
            'faq' => $faq,
            'meta' => $this->meta($locale, '', 'home', [$this->website($locale, ''), $this->faqSchema($faq)]),
        ]);
    }

    public function pricing(string $locale): View
    {
        $locale = $this->locale($locale);

        return view('site.pricing', [
            'locale' => $locale,
            'plans' => PublicSite::plans($locale),
            'facilities' => PublicSite::facilities(),
            'meta' => $this->meta($locale, 'pricing', 'pricing', [$this->website($locale, 'pricing')]),
        ]);
    }

    public function help(string $locale): View
    {
        $locale = $this->locale($locale);
        $faq = PublicSite::faq();

        return view('site.help', [
            'locale' => $locale,
            'tools' => PublicSite::tools(),
            'faq' => $faq,
            'meta' => $this->meta($locale, 'help', 'help', [$this->website($locale, 'help'), $this->faqSchema($faq)]),
        ]);
    }

    /** A page the platform team wrote. A page that is not published does not exist for visitors. */
    public function page(string $locale, string $slug): View
    {
        $locale = $this->locale($locale);
        $page = SitePages::view($slug, $locale);
        abort_if($page === null, 404);
        $alternates = ['bn' => route('site.page', ['bn', $slug]), 'en' => route('site.page', ['en', $slug])];

        return view('site.page', [
            'locale' => $locale,
            'page' => $page,
            'meta' => [
                'title' => $page['title'].' · '.__('site.brand'),
                'description' => $page['description'],
                'canonical' => $alternates[$locale],
                'alternates' => $alternates,
                'schemas' => [],
            ],
        ]);
    }

    /** One entry per public page, each linking to its twin in the other language. */
    public function sitemap(): Response
    {
        $entries = [];
        foreach (['', 'pricing', 'help'] as $page) {
            $alternates = PublicSite::alternates($page);
            foreach ($alternates as $url) {
                $links = '';
                foreach ($alternates as $language => $href) {
                    $links .= sprintf('<xhtml:link rel="alternate" hreflang="%s" href="%s"/>', $language, $this->xml($href));
                }
                $entries[] = '<url><loc>'.$this->xml($url).'</loc>'.$links.'</url>';
            }
        }
        foreach (SitePages::publishedSlugs() as $slug) {
            $alternates = ['bn' => route('site.page', ['bn', $slug]), 'en' => route('site.page', ['en', $slug])];
            foreach ($alternates as $url) {
                $links = '';
                foreach ($alternates as $language => $href) {
                    $links .= sprintf('<xhtml:link rel="alternate" hreflang="%s" href="%s"/>', $language, $this->xml($href));
                }
                $entries[] = '<url><loc>'.$this->xml($url).'</loc>'.$links.'</url>';
            }
        }
        foreach (PublicSite::toolUrls() as $url) {
            $entries[] = '<url><loc>'.$this->xml($url).'</loc></url>';
        }

        $document = '<?xml version="1.0" encoding="UTF-8"?>'."\n"
            .'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'
            .implode('', $entries).'</urlset>'."\n";

        return response($document, 200, ['Content-Type' => 'application/xml; charset=UTF-8']);
    }

    /** Public pages stay open to crawlers; the shop workspace, platform admin and one-time links do not. */
    public function robots(): Response
    {
        $lines = ['User-agent: *', 'Disallow: /app', 'Disallow: /admin', 'Disallow: /login', 'Disallow: /receive/', '', 'Sitemap: '.route('site.sitemap')];

        return response(implode("\n", $lines)."\n", 200, ['Content-Type' => 'text/plain; charset=UTF-8']);
    }

    private function locale(?string $requested): string
    {
        $locale = $requested !== null && in_array($requested, PublicSite::LOCALES, true) ? $requested : app()->getLocale();
        app()->setLocale($locale);

        return $locale;
    }

    /**
     * @param  list<array<string, mixed>>  $schemas
     * @return array{title: string, description: string, canonical: string, alternates: array{bn: string, en: string}, schemas: list<array<string, mixed>>}
     */
    private function meta(string $locale, string $page, string $key, array $schemas): array
    {
        return [
            'title' => __('site.'.$key.'.meta_title'),
            'description' => __('site.'.$key.'.meta_description'),
            'canonical' => PublicSite::url($locale, $page),
            'alternates' => PublicSite::alternates($page),
            'schemas' => $schemas,
        ];
    }

    /** @return array<string, mixed> */
    private function website(string $locale, string $page): array
    {
        return [
            '@context' => 'https://schema.org',
            '@type' => 'WebSite',
            'name' => __('site.brand'),
            'url' => PublicSite::url($locale, $page),
            'inLanguage' => $locale,
        ];
    }

    /**
     * The same questions the page shows: structured data that disagrees with the visible text is worse than none.
     *
     * @param  list<array{q: string, a: string}>  $faq
     * @return array<string, mixed>
     */
    private function faqSchema(array $faq): array
    {
        return [
            '@context' => 'https://schema.org',
            '@type' => 'FAQPage',
            'mainEntity' => array_map(fn (array $item): array => [
                '@type' => 'Question',
                'name' => $item['q'],
                'acceptedAnswer' => ['@type' => 'Answer', 'text' => $item['a']],
            ], $faq),
        ];
    }

    private function xml(string $value): string
    {
        return htmlspecialchars($value, ENT_XML1 | ENT_QUOTES, 'UTF-8');
    }
}
