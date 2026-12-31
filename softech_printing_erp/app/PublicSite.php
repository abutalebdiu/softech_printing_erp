<?php

namespace App;

use Illuminate\Support\Facades\DB;

/**
 * Everything the public pages (landing, pricing, help, sitemap) need, kept out of the controller.
 * Copy lives in lang/{bn,en}/site.php; plans come from the same catalogue shops subscribe from.
 */
final class PublicSite
{
    public const LOCALES = ['bn', 'en'];

    /** The landing page shows the first few questions; the help page shows all of them. */
    public const FAQ_ON_HOME = 5;

    public const PLANS_ON_HOME = 3;

    private const PLAN_LIMIT = 24;

    /** The pages a person passes on the way into the workspace. */
    private const ACCOUNT_ROUTES = ['login', 'register', 'password.request', 'password.reset', 'password.code', 'verification.notice', 'approval.notice'];

    /**
     * The shop's own numbers and addresses, the same in both languages. The street address and the opening hours are
     * wording, so they are under `site.contact` in lang/{bn,en}. The WhatsApp number is set by the platform owner
     * (App\PlatformOptions).
     */
    public const CONTACT = [
        'phones' => ['01711-227317', '01933-332133'],
        'email' => 'kamalzaman2003@gmail.com',
        'facebook' => 'https://www.facebook.com/profile.php?id=100063498761104',
        'map' => 'https://maps.google.com/?q=রামপাল,মুন্সিগঞ্জ',
    ];

    /**
     * What a paid package adds to a shop, grouped the way a working day meets it. Each item names the modules it needs;
     * the wording is under `site.facilities` in lang/{bn,en}. Only built features belong here.
     */
    private const FACILITIES = [
        'jobs' => ['icon' => 'clipboard', 'items' => ['numbers' => ['M12'], 'board' => ['M12'], 'customers' => ['M12'], 'link' => ['M12'], 'warning' => ['M12', 'M13']]],
        'billing' => ['icon' => 'receipt', 'items' => ['invoice' => ['M13'], 'dues' => ['M13'], 'print' => ['M13'], 'void' => ['M13']]],
        'accounts' => ['icon' => 'chart', 'items' => ['cash' => ['M13'], 'shifts' => ['M13'], 'bank' => ['M13'], 'reports' => ['M13']]],
        'studio' => ['icon' => 'camera', 'items' => ['photo' => ['M03', 'M04'], 'papers' => ['M05', 'M06', 'M07'], 'transfer' => ['M11'], 'templates' => ['M08']]],
        'print' => ['icon' => 'printer', 'items' => ['press' => ['M24'], 'cost' => ['M23'], 'printers' => ['M14'], 'stock' => ['M13'], 'purchases' => ['M13']]],
        'team' => ['icon' => 'users', 'items' => ['branches' => ['M02'], 'staff' => ['M02'], 'catalog' => ['M02']]],
    ];

    private const BANGLA_DIGITS = ['0' => '০', '1' => '১', '2' => '২', '3' => '৩', '4' => '৪', '5' => '৫', '6' => '৬', '7' => '৭', '8' => '৮', '9' => '৯'];

    /** @return list<array{key: string, route: string, icon: string}> */
    public static function tools(): array
    {
        return [
            ['key' => 'photo', 'route' => 'photo.free', 'icon' => 'camera'],
            ['key' => 'id_copy', 'route' => 'id-copy.free', 'icon' => 'idCard'],
            ['key' => 'photo_resize', 'route' => 'photo-resize.free', 'icon' => 'image'],
            ['key' => 'signature', 'route' => 'signature-resize.free', 'icon' => 'pen'],
            ['key' => 'scanner', 'route' => 'scanner.free', 'icon' => 'scan'],
            ['key' => 'pdf', 'route' => 'pdf.free', 'icon' => 'file'],
            ['key' => 'codes', 'route' => 'codes.free', 'icon' => 'qr'],
            ['key' => 'bangla', 'route' => 'bangla.free', 'icon' => 'pen'],
            ['key' => 'cv', 'route' => 'cv.free', 'icon' => 'cv'],
            ['key' => 'compress', 'route' => 'compress.free', 'icon' => 'image'],
        ];
    }

    /** Whether a page drawn in the browser carries the public site's header and footer. */
    public static function wearsChrome(?string $route): bool
    {
        return self::toolForRoute($route) !== null || in_array($route, self::ACCOUNT_ROUTES, true);
    }

    /** The free tool that a route name belongs to (`pdf.free` is the PDF tools page), or null for any other route. */
    public static function toolForRoute(?string $route): ?array
    {
        foreach (self::tools() as $tool) {
            if ($tool['route'] === $route) {
                return $tool;
            }
        }

        return null;
    }

    /**
     * What the first HTML of a free tool page says about itself, for search engines and link previews. The page is
     * drawn in the browser, so without this the crawler sees an empty page. The tool pages have one address for both
     * languages (the visitor's language is remembered), so there are no language alternates, only a canonical address.
     *
     * @param  array{key: string, route: string, icon: string}  $tool
     * @return array{title: string, description: string, canonical: string, locale: string, name: string, text: string, schema: array<string, mixed>}
     */
    public static function toolMeta(array $tool): array
    {
        $name = (string) __('site.tools.'.$tool['key'].'.name');
        $text = (string) __('site.tools.'.$tool['key'].'.text');
        $canonical = route($tool['route']);

        return [
            'title' => __('site.tools.meta_title', ['name' => $name, 'brand' => __('site.brand')]),
            'description' => trim($text.' '.__('site.tools.meta_suffix')),
            'canonical' => $canonical,
            'locale' => app()->getLocale(),
            'name' => $name,
            'text' => $text,
            'schema' => [
                '@context' => 'https://schema.org',
                '@type' => 'WebApplication',
                'name' => $name,
                'description' => $text,
                'url' => $canonical,
                'applicationCategory' => 'UtilitiesApplication',
                'operatingSystem' => 'Any',
                'inLanguage' => app()->getLocale(),
                'isAccessibleForFree' => true,
                'offers' => ['@type' => 'Offer', 'price' => '0', 'priceCurrency' => 'BDT'],
            ],
        ];
    }

    /** The dialling link of one of the shop's numbers. */
    public static function dial(string $phone): string
    {
        return 'tel:'.str_replace('-', '', $phone);
    }

    /**
     * The ways to reach the shop, drawn by the Blade pages and by the free tool pages alike.
     *
     * @return list<array{label: string, href: string, icon: string}>
     */
    public static function contactLinks(): array
    {
        $whatsApp = PlatformOptions::whatsAppUrl();

        return [
            ...array_map(fn (string $phone): array => ['label' => $phone, 'href' => self::dial($phone), 'icon' => 'phone'], self::CONTACT['phones']),
            ...($whatsApp === null ? [] : [['label' => (string) __('site.contact.whatsapp'), 'href' => $whatsApp, 'icon' => 'whatsapp']]),
            ['label' => self::CONTACT['email'], 'href' => 'mailto:'.self::CONTACT['email'], 'icon' => 'mail'],
            ['label' => (string) __('site.contact.facebook'), 'href' => self::CONTACT['facebook'], 'icon' => 'external'],
            ['label' => (string) __('site.contact.map'), 'href' => self::CONTACT['map'], 'icon' => 'pin'],
        ];
    }

    /**
     * The corner button that opens a chat with support; null when the platform owner offers none.
     *
     * @return array{href: string, label: string}|null
     */
    public static function whatsAppButton(): ?array
    {
        $url = PlatformOptions::whatsAppUrl();

        return $url === null ? null : ['href' => $url, 'label' => (string) __('site.contact.whatsapp_support')];
    }

    /**
     * The header and footer links of the public site, already in the visitor's language, for the free tool pages
     * (which are drawn in the browser and so cannot use the Blade layout).
     *
     * @return array<string, mixed>
     */
    public static function chrome(string $locale, bool $signedIn): array
    {
        $home = route('site.home', $locale);
        $pages = array_map(fn (array $page): array => ['label' => $page['title'], 'href' => route('site.page', [$locale, $page['slug']]), 'icon' => 'file'], SitePages::footer($locale));

        return [
            'brand' => __('site.brand'),
            'home' => $home,
            'navLabel' => __('site.nav.label'),
            'skip' => __('site.nav.skip'),
            'menu' => __('site.nav.menu'),
            'nav' => [
                ['label' => __('site.nav.services'), 'href' => $home.'#services', 'icon' => 'printer'],
                ['label' => __('site.nav.tools'), 'href' => $home.'#tools', 'icon' => 'grid'],
                ['label' => __('site.nav.pricing'), 'href' => route('site.pricing', $locale), 'icon' => 'tag'],
                ['label' => __('site.nav.help'), 'href' => route('site.help', $locale), 'icon' => 'help'],
                ['label' => __('site.nav.contact'), 'href' => $home.'#contact', 'icon' => 'phone'],
            ],
            'account' => $signedIn
                ? [['label' => __('site.nav.dashboard'), 'href' => route('dashboard'), 'icon' => 'grid']]
                : [['label' => __('site.nav.login'), 'href' => route('login'), 'icon' => 'login'], ['label' => __('site.nav.register'), 'href' => route('register'), 'icon' => 'userPlus']],
            'toolsLabel' => __('site.nav.tools'),
            'tools' => array_map(fn (array $tool): array => ['label' => (string) __('site.tools.'.$tool['key'].'.name'), 'href' => route($tool['route']), 'icon' => $tool['icon']], self::tools()),
            'linksLabel' => __('site.footer.links'),
            'links' => [
                ['label' => __('site.nav.pricing'), 'href' => route('site.pricing', $locale), 'icon' => 'tag'],
                ['label' => __('site.nav.help'), 'href' => route('site.help', $locale), 'icon' => 'help'],
                ...$pages,
            ],
            'tagline' => __('site.footer.tagline'),
            'whatsApp' => self::whatsAppButton(),
            'address' => __('site.contact.address'),
            'contacts' => self::contactLinks(),
            'hours' => array_map(fn (array $row): string => $row['days'].': '.$row['time'], trans('site.contact.hours')),
            'copyright' => __('site.footer.copy', ['year' => self::digits((string) now()->year, $locale), 'brand' => __('site.brand')]),
        ];
    }

    /** @return list<array{q: string, a: string}> */
    public static function faq(?int $limit = null): array
    {
        /** @var list<array{q: string, a: string}> $items */
        $items = trans('site.faq.items');

        return $limit === null ? $items : array_slice($items, 0, $limit);
    }

    /** @return array{bn: string, en: string} the same page in each language */
    public static function alternates(string $page = ''): array
    {
        return ['bn' => self::url('bn', $page), 'en' => self::url('en', $page)];
    }

    public static function url(string $locale, string $page = ''): string
    {
        return $page === '' ? route('site.home', $locale) : route('site.'.$page, $locale);
    }

    /** @return list<string> the locale-free public pages, each listed once in the sitemap */
    public static function toolUrls(): array
    {
        return array_map(fn (array $tool): string => route($tool['route']), self::tools());
    }

    /**
     * Active plans in the viewer's language, with their module names. Two queries however many plans there are.
     *
     * @return list<array{name: string, price: string, term_days: string, trial_days: ?string, branches: string, staff: string, storage: ?string, modules: list<string>}>
     */
    public static function plans(string $locale, ?int $limit = null): array
    {
        $plans = DB::table('plans')->where('status', 'active')->orderByRaw('CAST(price AS DECIMAL(18,2))')->orderBy('id')->limit($limit ?? self::PLAN_LIMIT)->get();
        if ($plans->isEmpty()) {
            return [];
        }
        $modules = PlanCatalog::modulesForPlans($plans->pluck('id')->all());

        return $plans->map(function (object $plan) use ($locale, $modules): array {
            $terms = PlanCatalog::terms($plan, $modules->get($plan->id, collect()));

            return [
                'code' => (string) $plan->code,
                'name' => (string) ($locale === 'bn' ? $terms['name_bn'] : $terms['name_en']),
                'free' => Money::minor($terms['price']) === 0,
                'price' => self::digits($terms['price'], $locale),
                'term_days' => self::digits((string) $terms['term_days'], $locale),
                'trial_days' => $terms['trial_days'] > 0 ? self::digits((string) $terms['trial_days'], $locale) : null,
                'branches' => self::limit((int) $terms['branch_limit'], $locale),
                'staff' => self::limit((int) $terms['staff_limit'], $locale),
                'storage' => self::storage((int) $terms['storage_bytes'], $locale),
                'modules' => array_map(fn (string $code): string => PlanCatalog::MODULES[$code][$locale]
                    .(in_array($code, PlanCatalog::AVAILABLE, true) ? '' : ' ('.__('site.pricing.soon', [], $locale).')'), $terms['modules']),
            ];
        })->all();
    }

    /**
     * The facilities to show on the public pages. An item appears only when some published plan includes what it needs,
     * so the page does not offer what is not sold. While no plan is published, everything built is shown.
     *
     * @return list<array{key: string, icon: string, items: list<string>}>
     */
    public static function facilities(): array
    {
        $sold = DB::table('plan_modules')->join('plans', 'plans.id', '=', 'plan_modules.plan_id')
            ->where('plans.status', 'active')->where('plan_modules.enabled', true)->distinct()->pluck('module_code')->all();
        $modules = $sold === [] ? PlanCatalog::AVAILABLE : array_intersect($sold, PlanCatalog::AVAILABLE);

        $groups = [];
        foreach (self::FACILITIES as $key => $group) {
            $items = array_keys(array_filter($group['items'], fn (array $needs): bool => array_diff($needs, $modules) === []));
            if ($items !== []) {
                $groups[] = ['key' => $key, 'icon' => $group['icon'], 'items' => $items];
            }
        }

        return $groups;
    }

    public static function digits(string $value, string $locale): string
    {
        return $locale === 'bn' ? strtr($value, self::BANGLA_DIGITS) : $value;
    }

    private static function limit(int $value, string $locale): string
    {
        return $value >= PlanCatalog::UNLIMITED ? self::unlimited($locale) : self::digits((string) $value, $locale);
    }

    private static function unlimited(string $locale): string
    {
        return $locale === 'bn' ? 'আনলিমিটেড' : 'Unlimited';
    }

    private static function storage(int $bytes, string $locale): ?string
    {
        if ($bytes === 0) {
            return null;
        }
        $megabytes = intdiv($bytes, 1048576);
        if ($megabytes >= PlanCatalog::UNLIMITED) {
            return self::unlimited($locale);
        }
        $text = $megabytes >= 1024 ? rtrim(rtrim(number_format($megabytes / 1024, 1, '.', ''), '0'), '.').' GB' : $megabytes.' MB';

        return self::digits($text, $locale);
    }
}
