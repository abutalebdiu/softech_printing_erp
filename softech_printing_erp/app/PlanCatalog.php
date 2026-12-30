<?php

namespace App;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

final class PlanCatalog
{
    /** A branch, staff or storage (MB) limit at this value is shown as unlimited. */
    public const UNLIMITED = 2147483647;

    public const MODULES = [
        'M01' => ['bn' => 'প্ল্যাটফর্ম পরিচালনা', 'en' => 'SaaS administration'],
        'M02' => ['bn' => 'দোকান পরিচালনা', 'en' => 'Shop management'],
        'M03' => ['bn' => 'পাসপোর্ট ছবি', 'en' => 'Passport photo studio'],
        'M04' => ['bn' => 'পরিচয়পত্র প্রিন্ট', 'en' => 'ID printing'],
        'M05' => ['bn' => 'স্ক্যান ও লেখা পড়া', 'en' => 'Scanning and OCR'],
        'M06' => ['bn' => 'PDF পরিচালনা', 'en' => 'PDF management'],
        'M07' => ['bn' => 'সিভি তৈরি', 'en' => 'CV builder'],
        'M08' => ['bn' => 'নথির টেমপ্লেট', 'en' => 'Document templates'],
        'M10' => ['bn' => 'গ্রাফিক্স ডিজাইন', 'en' => 'Graphic design'],
        'M11' => ['bn' => 'QR দিয়ে ফাইল পাঠানো', 'en' => 'QR file transfer'],
        'M12' => ['bn' => 'গ্রাহক ও কাজ', 'en' => 'Customers and jobs'],
        'M13' => ['bn' => 'বিক্রি ও হিসাব', 'en' => 'Sales and accounting'],
        'M14' => ['bn' => 'প্রিন্টার পরিচালনা', 'en' => 'Printer management'],
        'M15' => ['bn' => 'ফাইল সংরক্ষণ ও ব্যাকআপ', 'en' => 'Storage and backup'],
        'M16' => ['bn' => 'রিপোর্ট ও হিসাব বিশ্লেষণ', 'en' => 'Reports and analytics'],
        'M17' => ['bn' => 'বাংলাদেশের অনলাইন সেবা', 'en' => 'Bangladesh online services'],
        'M18' => ['bn' => 'ছবি ও স্বাক্ষরের মাপ', 'en' => 'Photo and signature resizing'],
        'M19' => ['bn' => 'ছবি সম্পাদনা', 'en' => 'Advanced photo lab'],
        'M20' => ['bn' => 'বাংলা ভাষার টুল', 'en' => 'Bangla language tools'],
        'M21' => ['bn' => 'অফিসের লেখালেখি', 'en' => 'Office writing assistant'],
        'M22' => ['bn' => 'গ্রাহকের অনলাইন পাতা', 'en' => 'Customer portal'],
        'M23' => ['bn' => 'প্রিন্টের খরচ হিসাব', 'en' => 'Print cost calculator'],
        'M24' => ['bn' => 'উন্নত প্রিন্ট ব্যবস্থা', 'en' => 'Advanced printing'],
        'M25' => ['bn' => 'টেমপ্লেটের বাজার', 'en' => 'Template marketplace'],
        'M26' => ['bn' => 'ফটোগ্রাফির কাজ', 'en' => 'Photography management'],
        'M27' => ['bn' => 'মূল্যপ্রস্তাব ও উৎপাদন', 'en' => 'Quotations and production'],
        'M28' => ['bn' => 'সারি ও টোকেন', 'en' => 'Queue and tokens'],
        'M29' => ['bn' => 'স্বয়ংক্রিয় কাজ', 'en' => 'Workflow automation'],
        'M30' => ['bn' => 'সরঞ্জাম পরিচালনা', 'en' => 'Equipment management'],
        'M31' => ['bn' => 'বিপণন ও গ্রাহক সুবিধা', 'en' => 'Marketing and loyalty'],
        'M32' => ['bn' => 'ডেলিভারি পরিচালনা', 'en' => 'Delivery management'],
        'M33' => ['bn' => 'নথির ভল্ট', 'en' => 'Document vault'],
        'M34' => ['bn' => 'প্রতিষ্ঠানের কাজ', 'en' => 'Corporate B2B'],
        'M35' => ['bn' => 'রিসেলার ও এজেন্ট', 'en' => 'Resellers and agents'],
        'M36' => ['bn' => 'সবার জন্য ফ্রি টুল', 'en' => 'Public tools and SEO'],
    ];

    /**
     * The modules that give a shop something today. A plan cannot be published with any other module, and an older plan
     * that has one shows it as "coming soon", so nothing that is not built is sold.
     */
    public const AVAILABLE = ['M01', 'M02', 'M03', 'M04', 'M05', 'M06', 'M07', 'M08', 'M10', 'M11', 'M12', 'M13', 'M14', 'M18', 'M20', 'M23', 'M24', 'M36'];

    /** @return array<string, array{bn: string, en: string, soon: bool}> The module names, with what is not built yet marked. */
    public static function names(): array
    {
        $names = [];
        foreach (self::MODULES as $code => $module) {
            $names[$code] = [...$module, 'soon' => ! in_array($code, self::AVAILABLE, true)];
        }

        return $names;
    }

    /**
     * What a new shop can choose when it registers: each published plan that is a free trial or a paid term, the
     * cheapest first.
     *
     * @return list<array{code: string, name_bn: string, name_en: string, price: string, term_days: int, trial_days: int, kind: string, full: bool}>
     */
    public static function offers(): array
    {
        $plans = DB::table('plans')->where('status', 'active')->orderByRaw('CAST(price AS DECIMAL(18,2))')->orderBy('id')->get();
        $modules = self::modulesForPlans($plans->pluck('id')->all());

        return $plans
            ->map(function (object $plan) use ($modules): ?array {
                $price = Money::decimal((string) $plan->price);
                $kind = match (true) {
                    $price !== '0.00' => 'paid',
                    $plan->trial_days > 0 => 'trial',
                    default => null,
                };

                return $kind === null ? null : [
                    'code' => $plan->code, 'name_bn' => $plan->name_bn, 'name_en' => $plan->name_en, 'price' => $price,
                    'term_days' => (int) $plan->term_days, 'trial_days' => (int) $plan->trial_days, 'kind' => $kind,
                    // Whether it opens every part that is built.
                    'full' => array_diff(self::AVAILABLE, $modules->get($plan->id, collect())->pluck('module_code')->all()) === [],
                ];
            })->filter()->values()->all();
    }

    public static function modulesForPlans(array $planIds): Collection
    {
        return DB::table('plan_modules')->whereIn('plan_id', $planIds)->where('enabled', true)
            ->orderBy('module_code')->get(['plan_id', 'module_code', 'limits'])->groupBy('plan_id');
    }

    /** @return list<string> */
    public static function moduleCodes(array $modules): array
    {
        return array_values(array_filter(array_keys(self::MODULES), fn (string $code): bool => in_array($code, $modules, true)));
    }

    /** @return array<string, mixed> */
    public static function terms(object $plan, Collection $modules): array
    {
        $included = $modules->filter(fn (object $module): bool => isset(self::MODULES[$module->module_code]));

        return [
            'code' => $plan->code,
            'name_bn' => $plan->name_bn,
            'name_en' => $plan->name_en,
            'price' => Money::decimal((string) $plan->price),
            'term_days' => $plan->term_days,
            'trial_days' => $plan->trial_days,
            'branch_limit' => $plan->branch_limit,
            'staff_limit' => $plan->staff_limit,
            'storage_bytes' => $plan->storage_bytes,
            'modules' => $included->pluck('module_code')->values()->all(),
            'module_limits' => $included->whereNotNull('limits')->mapWithKeys(
                fn (object $module): array => [$module->module_code => json_decode($module->limits, true, flags: JSON_THROW_ON_ERROR)],
            )->all(),
        ];
    }
}
