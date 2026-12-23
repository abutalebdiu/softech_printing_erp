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
     * @return list<array{name: string, price: string, term_days: string, trial_days: ?string, branches: string, staff: string, storage: string, modules: list<string>}>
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
                'name' => (string) ($locale === 'bn' ? $terms['name_bn'] : $terms['name_en']),
                'price' => self::digits($terms['price'], $locale),
                'term_days' => self::digits((string) $terms['term_days'], $locale),
                'trial_days' => $terms['trial_days'] > 0 ? self::digits((string) $terms['trial_days'], $locale) : null,
                'branches' => self::digits((string) $terms['branch_limit'], $locale),
                'staff' => self::digits((string) $terms['staff_limit'], $locale),
                'storage' => self::storage((int) $terms['storage_bytes'], $locale),
                'modules' => array_map(fn (string $code): string => PlanCatalog::MODULES[$code][$locale], $terms['modules']),
            ];
        })->all();
    }

    public static function digits(string $value, string $locale): string
    {
        return $locale === 'bn' ? strtr($value, self::BANGLA_DIGITS) : $value;
    }

    private static function storage(int $bytes, string $locale): string
    {
        $megabytes = intdiv($bytes, 1048576);
        $text = $megabytes >= 1024 ? rtrim(rtrim(number_format($megabytes / 1024, 1, '.', ''), '0'), '.').' GB' : $megabytes.' MB';

        return self::digits($text, $locale);
    }
}
