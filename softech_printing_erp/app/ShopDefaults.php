<?php

namespace App;

use Illuminate\Support\Facades\DB;

/**
 * What a new shop starts with, so it can bill on its first day: the service categories and services with a price,
 * the two print price lists, common stock items and the starter templates. The prices are only a starting point
 * and the shop changes them as it likes. Only what is missing is added, so nothing a shop wrote is overwritten.
 */
final class ShopDefaults
{
    /**
     * Starter services of each starter category, as `[code, name_bn, name_en, unit, price]`.
     *
     * @var array<string, list<array{0: string, 1: string, 2: string, 3: string, 4: string}>>
     */
    private const SERVICES = [
        'photocopy' => [
            ['copy-a4', 'A4 ফটোকপি (এক পিঠ)', 'A4 photocopy (one side)', 'page', '2'],
            ['copy-a4-duplex', 'A4 ফটোকপি (দুই পিঠ)', 'A4 photocopy (both sides)', 'sheet', '3'],
            ['copy-legal', 'লিগ্যাল ফটোকপি', 'Legal photocopy', 'page', '3'],
            ['copy-a3', 'A3 ফটোকপি', 'A3 photocopy', 'page', '5'],
            ['copy-a4-colour', 'A4 রঙিন ফটোকপি', 'A4 colour photocopy', 'page', '15'],
            ['copy-id', 'আইডি কার্ড ফটোকপি', 'ID card photocopy', 'item', '5'],
        ],
        'printing' => [
            ['print-a4', 'A4 সাদা-কালো প্রিন্ট', 'A4 black and white print', 'page', '5'],
            ['print-a4-colour', 'A4 রঙিন প্রিন্ট', 'A4 colour print', 'page', '15'],
            ['print-legal', 'লিগ্যাল সাদা-কালো প্রিন্ট', 'Legal black and white print', 'page', '7'],
            ['print-legal-colour', 'লিগ্যাল রঙিন প্রিন্ট', 'Legal colour print', 'page', '20'],
            ['print-a3', 'A3 সাদা-কালো প্রিন্ট', 'A3 black and white print', 'page', '10'],
            ['print-a3-colour', 'A3 রঙিন প্রিন্ট', 'A3 colour print', 'page', '30'],
        ],
        'composing' => [
            ['type-bn', 'বাংলা কম্পোজ', 'Bangla typing', 'page', '30'],
            ['type-en', 'ইংরেজি কম্পোজ', 'English typing', 'page', '25'],
            ['type-ar', 'আরবি কম্পোজ', 'Arabic typing', 'page', '50'],
            ['cv', 'সিভি বা বায়োডাটা তৈরি', 'CV or biodata', 'job', '100'],
            ['letter', 'আবেদনপত্র লেখা', 'Application letter writing', 'job', '50'],
        ],
        'scanning' => [
            ['scan-doc', 'ডকুমেন্ট স্ক্যান', 'Document scan', 'page', '10'],
            ['scan-photo', 'ছবি স্ক্যান', 'Photo scan', 'item', '20'],
            ['scan-email', 'স্ক্যান করে ইমেইল পাঠানো', 'Scan and email', 'job', '30'],
        ],
        'online-form' => [
            ['job-application', 'চাকরির অনলাইন আবেদন', 'Online job application', 'job', '100'],
            ['admission-application', 'ভর্তির অনলাইন আবেদন', 'Online admission application', 'job', '100'],
            ['passport-application', 'পাসপোর্টের অনলাইন আবেদন', 'Online passport application', 'job', '200'],
            ['birth-application', 'জন্ম নিবন্ধনের আবেদন', 'Birth registration application', 'job', '100'],
            ['nid-correction', 'জাতীয় পরিচয়পত্র সংশোধনের আবেদন', 'NID correction application', 'job', '200'],
            ['etin', 'ই-টিন আবেদন', 'e-TIN application', 'job', '150'],
            ['online-copy', 'অনলাইন থেকে ফলাফল বা কাগজ বের করা', 'Result or document from online', 'job', '30'],
        ],
        'photo-print' => [
            ['photo-4r', '4R ছবি প্রিন্ট', '4R photo print', 'sheet', '20'],
            ['photo-5r', '5R ছবি প্রিন্ট', '5R photo print', 'sheet', '40'],
            ['photo-6r', '6R ছবি প্রিন্ট', '6R photo print', 'sheet', '60'],
            ['photo-8r', '8R ছবি প্রিন্ট', '8R photo print', 'sheet', '100'],
            ['photo-a4', 'A4 ছবি প্রিন্ট', 'A4 photo print', 'sheet', '80'],
            ['photo-12x18', '12x18 ছবি প্রিন্ট', '12x18 photo print', 'sheet', '250'],
        ],
        'passport-photo' => [
            ['passport-4', 'পাসপোর্ট সাইজ ছবি (৪ কপি)', 'Passport-size photos (4 copies)', 'job', '60'],
            ['passport-8', 'পাসপোর্ট সাইজ ছবি (৮ কপি)', 'Passport-size photos (8 copies)', 'job', '100'],
            ['stamp-8', 'স্ট্যাম্প সাইজ ছবি (৮ কপি)', 'Stamp-size photos (8 copies)', 'job', '60'],
            ['visa-photo', 'ভিসার ছবি (এক সেট)', 'Visa photo (one set)', 'job', '150'],
        ],
        'photo-frame' => [
            ['frame-5x7', '5x7 ছবি বাঁধাই', '5x7 photo frame', 'item', '150'],
            ['frame-8x10', '8x10 ছবি বাঁধাই', '8x10 photo frame', 'item', '250'],
            ['frame-10x12', '10x12 ছবি বাঁধাই', '10x12 photo frame', 'item', '350'],
            ['frame-12x18', '12x18 ছবি বাঁধাই', '12x18 photo frame', 'item', '600'],
        ],
        'lamination' => [
            ['lam-card', 'কার্ড ল্যামিনেশন', 'Card lamination', 'item', '20'],
            ['lam-a4', 'A4 ল্যামিনেশন', 'A4 lamination', 'item', '30'],
            ['lam-legal', 'লিগ্যাল ল্যামিনেশন', 'Legal lamination', 'item', '40'],
            ['lam-a3', 'A3 ল্যামিনেশন', 'A3 lamination', 'item', '60'],
        ],
        'binding' => [
            ['bind-spiral', 'স্পাইরাল বাইন্ডিং', 'Spiral binding', 'item', '40'],
            ['bind-tape', 'টেপ বাইন্ডিং', 'Tape binding', 'item', '20'],
            ['bind-hard', 'হার্ড কভার বাইন্ডিং', 'Hard cover binding', 'item', '200'],
        ],
        'design' => [
            ['photo-edit', 'ছবি এডিট বা ব্যাকগ্রাউন্ড বদল', 'Photo edit or background change', 'job', '50'],
            ['photo-restore', 'পুরনো ছবি ঠিক করা', 'Old photo restoration', 'job', '200'],
            ['design-card', 'ভিজিটিং কার্ড ডিজাইন', 'Visiting card design', 'job', '200'],
            ['design-banner', 'ব্যানার ডিজাইন', 'Banner design', 'job', '250'],
            ['design-poster', 'পোস্টার ডিজাইন', 'Poster design', 'job', '300'],
        ],
        'offset-print' => [
            ['leaflet-1000', 'লিফলেট ছাপা (১০০০ কপি)', 'Leaflets (1,000 copies)', 'job', '1800'],
            ['poster-1000', 'পোস্টার ছাপা (১০০০ কপি)', 'Posters (1,000 copies)', 'job', '5000'],
            ['memo-10', 'ক্যাশ মেমো বই (১০টি)', 'Cash memo books (10)', 'job', '900'],
            ['pad-10', 'প্যাড ছাপা (১০টি)', 'Letter pads (10)', 'job', '800'],
            ['calendar', 'ক্যালেন্ডার ছাপা', 'Calendar printing', 'item', '60'],
        ],
        'card-print' => [
            ['card-1000', 'ভিজিটিং কার্ড (১০০০টি)', 'Visiting cards (1,000)', 'job', '1200'],
            ['card-100', 'ডিজিটাল ভিজিটিং কার্ড (১০০টি)', 'Digital visiting cards (100)', 'job', '250'],
            ['invitation', 'বিয়ে বা অনুষ্ঠানের কার্ড', 'Wedding or event card', 'item', '15'],
            ['pvc-card', 'পিভিসি আইডি কার্ড', 'PVC ID card', 'item', '100'],
        ],
        'banner' => [
            ['banner-pvc', 'পিভিসি ব্যানার (প্রতি বর্গফুট)', 'PVC banner (per sq ft)', 'item', '25'],
            ['banner-sticker', 'স্টিকার প্রিন্ট (প্রতি বর্গফুট)', 'Sticker print (per sq ft)', 'item', '50'],
            ['banner-stand', 'এক্স-স্ট্যান্ড ব্যানার', 'X-stand banner', 'item', '600'],
        ],
        'seal' => [
            ['seal-rubber', 'রাবার সিল', 'Rubber stamp', 'item', '200'],
            ['seal-round', 'গোল সিল', 'Round seal', 'item', '350'],
            ['seal-auto', 'অটো সিল', 'Self-inking stamp', 'item', '500'],
            ['seal-date', 'তারিখ সিল', 'Date stamp', 'item', '400'],
        ],
        'gift-print' => [
            ['mug-print', 'মগ প্রিন্ট', 'Printed mug', 'item', '250'],
            ['tshirt-print', 'টি-শার্ট প্রিন্ট', 'T-shirt print', 'item', '300'],
            ['key-ring', 'ছবিসহ চাবির রিং', 'Photo key ring', 'item', '80'],
            ['crest', 'ক্রেস্ট', 'Crest', 'item', '600'],
            ['badge', 'ব্যাজ', 'Badge', 'item', '30'],
        ],
        'event-photo' => [
            ['studio-portrait', 'স্টুডিওতে ছবি তোলা', 'Studio portrait', 'job', '100'],
            ['outdoor-shoot', 'আউটডোর ফটোশুট', 'Outdoor photo shoot', 'job', '1500'],
            ['event-still', 'অনুষ্ঠানের ছবি তোলা', 'Event photography', 'job', '3000'],
            ['event-video', 'অনুষ্ঠানের ভিডিও', 'Event video', 'job', '5000'],
            ['photo-album', 'ছবির অ্যালবাম তৈরি', 'Photo album', 'item', '1500'],
        ],
        'computer-service' => [
            ['windows-setup', 'উইন্ডোজ সেটআপ', 'Windows setup', 'job', '500'],
            ['software-install', 'সফটওয়্যার ইনস্টল', 'Software installation', 'job', '200'],
            ['virus-clean', 'ভাইরাস পরিষ্কার', 'Virus removal', 'job', '300'],
            ['printer-service', 'প্রিন্টার সার্ভিসিং', 'Printer servicing', 'job', '500'],
            ['data-copy', 'মোবাইল বা মেমোরি কার্ডে ফাইল দেওয়া', 'Files to a phone or memory card', 'job', '50'],
        ],
    ];

    /** The price of one printed side on the counter's quick bill, by paper and colour. */
    private const PRINT_PRICES = [
        'A4_bw' => '5.00', 'A4_colour' => '15.00', 'A3_bw' => '10.00', 'A3_colour' => '30.00',
        'Legal_bw' => '7.00', 'Legal_colour' => '20.00', '4x6_bw' => '15.00', '4x6_colour' => '20.00',
    ];

    /** The cost calculator adds the paper to the side rate: A4 70 gsm in black and white comes to 4 + 1. */
    private const RATE_CARD = [
        'sizes' => [
            'A4' => ['bw' => '4', 'color' => '14', 'papers' => [['gsm' => 70, 'price' => '1'], ['gsm' => 80, 'price' => '1.50'], ['gsm' => 120, 'price' => '4']], 'lamination' => ['matt' => '30', 'gloss' => '30']],
            'A3' => ['bw' => '8', 'color' => '28', 'papers' => [['gsm' => 70, 'price' => '2'], ['gsm' => 80, 'price' => '3'], ['gsm' => 120, 'price' => '8']], 'lamination' => ['matt' => '60', 'gloss' => '60']],
            'Legal' => ['bw' => '6', 'color' => '19', 'papers' => [['gsm' => 70, 'price' => '1'], ['gsm' => 80, 'price' => '2']], 'lamination' => ['matt' => '40', 'gloss' => '40']],
        ],
        'binding' => [
            ['name_bn' => 'স্পাইরাল বাইন্ডিং', 'name_en' => 'Spiral binding', 'price' => '40'],
            ['name_bn' => 'টেপ বাইন্ডিং', 'name_en' => 'Tape binding', 'price' => '20'],
            ['name_bn' => 'হার্ড কভার বাইন্ডিং', 'name_en' => 'Hard cover binding', 'price' => '200'],
        ],
        'discounts' => [],
        'minimum' => '0',
        'urgent_percent' => '0',
        'urgent_flat' => '0',
    ];

    /**
     * Stock items by SKU, as `[name_bn, name_en, unit]`.
     *
     * @var array<string, array{0: string, 1: string, 2: string}>
     */
    private const PRODUCTS = [
        'PAPER-A4' => ['A4 কাগজ', 'A4 paper', 'ream'],
        'PAPER-LEGAL' => ['লিগ্যাল কাগজ', 'Legal paper', 'ream'],
        'PAPER-A3' => ['A3 কাগজ', 'A3 paper', 'ream'],
        'PAPER-ART' => ['আর্ট পেপার', 'Art paper', 'ream'],
        'PHOTO-4R' => ['4R ফটো পেপার', '4R photo paper', 'pack'],
        'PHOTO-A4' => ['A4 ফটো পেপার', 'A4 photo paper', 'pack'],
        'TONER' => ['টোনার', 'Toner', 'item'],
        'INK' => ['প্রিন্টারের কালি', 'Printer ink', 'item'],
        'INK-OFFSET' => ['অফসেট কালি', 'Offset ink', 'kg'],
        'PLATE' => ['ছাপার প্লেট', 'Printing plate', 'item'],
        'LAM-POUCH' => ['ল্যামিনেশন পাউচ', 'Lamination pouch', 'pack'],
        'SPIRAL' => ['স্পাইরাল রিং', 'Spiral coil', 'pack'],
        'COVER' => ['বাইন্ডিং কভার', 'Binding cover', 'pack'],
        'FRAME' => ['ছবির ফ্রেম', 'Photo frame', 'item'],
        'FLEX' => ['ব্যানার মিডিয়া', 'Banner media', 'roll'],
    ];

    /** The stock items each business type usually buys. */
    private const STOCK = [
        'studio' => ['PHOTO-4R', 'PHOTO-A4', 'INK', 'LAM-POUCH', 'FRAME', 'PAPER-A4'],
        'computer_shop' => ['PAPER-A4', 'PAPER-LEGAL', 'TONER', 'INK', 'PHOTO-4R'],
        'photocopy_shop' => ['PAPER-A4', 'PAPER-LEGAL', 'PAPER-A3', 'TONER', 'LAM-POUCH', 'SPIRAL', 'COVER'],
        'printing_press' => ['PAPER-ART', 'PAPER-A4', 'INK-OFFSET', 'PLATE', 'FLEX', 'COVER'],
    ];

    /** Adds what the shop does not have yet. The caller holds the transaction and the shop's row. */
    public static function add(int $tenantId, int $actorId): void
    {
        $type = DB::table('tenants')->where('id', $tenantId)->value('business_type');

        $added = [
            'business_type' => $type,
            ...self::addCatalog($tenantId),
            'products' => self::products($tenantId, $type),
            'templates' => TemplateLibrary::copyStarters($tenantId),
        ];
        self::printPrices($tenantId);
        self::rateCard($tenantId);

        AuditLog::append('shop.defaults_added', 'tenant', $tenantId, $tenantId, $actorId, $added);
    }

    /**
     * The service categories and services the shop does not have yet. The caller holds the transaction.
     *
     * @return array{categories: int, services: int}
     */
    public static function addCatalog(int $tenantId): array
    {
        $type = DB::table('tenants')->where('id', $tenantId)->value('business_type');
        $categories = ShopSettings::insertMissingCategories($tenantId, $type);

        return ['categories' => count($categories), 'services' => self::services($tenantId)];
    }

    private static function services(int $tenantId): int
    {
        $now = now();
        $rows = [];
        // Nothing goes into a category the shop has switched off or archived.
        $categories = DB::table('service_categories')->where('tenant_id', $tenantId)->where('active', true)->whereNull('archived_at')
            ->get(['id', 'code', 'name_bn']);
        $written = DB::table('services')->where('tenant_id', $tenantId)->pluck('name_bn')->all();
        foreach (self::SERVICES as $category => $services) {
            // A category the shop wrote itself under the same name takes the services.
            $home = $categories->firstWhere('code', $category)
                ?? $categories->firstWhere('name_bn', ShopSettings::STARTER_CATEGORIES[$category][0]);
            foreach ($home === null ? [] : $services as [$code, $nameBn, $nameEn, $unit, $price]) {
                if (in_array($nameBn, $written, true)) {
                    continue;
                }
                $rows[] = [
                    'tenant_id' => $tenantId, 'category_id' => $home->id, 'code' => $code, 'name_bn' => $nameBn, 'name_en' => $nameEn,
                    'unit' => $unit, 'base_price' => Money::decimal($price), 'is_public' => false, 'active' => true,
                    'created_at' => $now, 'updated_at' => $now,
                ];
            }
        }

        return DB::table('services')->insertOrIgnore($rows);
    }

    private static function products(int $tenantId, string $businessType): int
    {
        $now = now();
        $rows = [];
        foreach (self::STOCK[$businessType] ?? [] as $sku) {
            [$nameBn, $nameEn, $unit] = self::PRODUCTS[$sku];
            // A reorder level of zero: the shop has not said how much it likes to keep.
            $rows[] = [
                'tenant_id' => $tenantId, 'sku' => $sku, 'name_bn' => $nameBn, 'name_en' => $nameEn, 'unit' => $unit,
                'reorder_qty' => '0.000', 'active' => true, 'created_at' => $now, 'updated_at' => $now,
            ];
        }

        return DB::table('products')->insertOrIgnore($rows);
    }

    private static function printPrices(int $tenantId): void
    {
        $settings = ShopSettings::decode(DB::table('tenants')->where('id', $tenantId)->value('settings'));
        if (isset($settings['print_prices'])) {
            return;
        }

        DB::table('tenants')->where('id', $tenantId)->update([
            'settings' => json_encode([...$settings, 'print_prices' => self::PRINT_PRICES], JSON_THROW_ON_ERROR), 'updated_at' => now(),
        ]);
    }

    private static function rateCard(int $tenantId): void
    {
        if (PrintRateCards::current($tenantId) !== null) {
            return;
        }

        DB::table('print_rate_cards')->insert([
            'tenant_id' => $tenantId, 'version' => 1, 'rules' => json_encode(PrintRateCards::rules(self::RATE_CARD), JSON_THROW_ON_ERROR),
            'created_by_user_id' => null, 'created_at' => now(),
        ]);
    }
}
