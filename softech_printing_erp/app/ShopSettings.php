<?php

namespace App;

use App\Http\Requests\RegisterShopRequest;
use App\Http\Requests\SaveShopSettingsRequest;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use RuntimeException;

/**
 * FR-02-01 to FR-02-03, FR-02-10 and FR-02-11: shop profile, branding, opening hours, the quick-task
 * dashboard and the starter service categories of a business type. Everything except the logo file lives
 * in the `tenants.settings` JSON column, so no extra table is needed. Only the owner can change it.
 *
 * @phpstan-type Hours array<string, array{open: string, close: string}|null>
 */
final class ShopSettings
{
    /** Opening hours are written in Bangladesh time, whatever the server clock uses. */
    public const TIMEZONE = 'Asia/Dhaka';

    /** Fixed palette so every colour keeps readable text on top of it. */
    public const COLORS = ['blue', 'green', 'red', 'purple', 'orange', 'slate'];

    /** Saturday first, the way the week starts in Bangladesh. */
    public const DAYS = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'];

    /** The six quick tasks of the workspace, in the default order. */
    public const CARDS = ['photoStudio', 'idCopy', 'signatureResize', 'pdfTools', 'newJob', 'counter'];

    public const LOGO_DISK = 'shop-assets';

    public const LOGO_SIDE = 256;

    /** Suggested order of the quick tasks for each type of business. The owner can change it. */
    private const SUGGESTED_CARDS = [
        'studio' => ['photoStudio', 'idCopy', 'signatureResize', 'pdfTools', 'newJob', 'counter'],
        'computer_shop' => ['signatureResize', 'photoStudio', 'pdfTools', 'idCopy', 'newJob', 'counter'],
        'photocopy_shop' => ['idCopy', 'pdfTools', 'counter', 'newJob', 'photoStudio', 'signatureResize'],
        'printing_press' => ['newJob', 'counter', 'pdfTools', 'photoStudio', 'idCopy', 'signatureResize'],
    ];

    /**
     * The service categories every shop starts with, as `code => [name_bn, name_en]`. A shop renames, switches off or
     * archives what it does not do.
     *
     * @var array<string, array{0: string, 1: string}>
     */
    public const STARTER_CATEGORIES = [
        'photocopy' => ['ফটোকপি', 'Photocopy'],
        'printing' => ['প্রিন্ট', 'Printing'],
        'composing' => ['কম্পোজ', 'Typing and composing'],
        'scanning' => ['স্ক্যান', 'Scanning'],
        'online-form' => ['অনলাইন আবেদন', 'Online applications'],
        'photo-print' => ['ছবি প্রিন্ট', 'Photo printing'],
        'passport-photo' => ['পাসপোর্ট সাইজ ছবি', 'Passport-size photos'],
        'photo-frame' => ['ছবি বাঁধাই', 'Photo framing'],
        'lamination' => ['ল্যামিনেশন', 'Lamination'],
        'binding' => ['বাইন্ডিং', 'Binding'],
        'design' => ['ডিজাইন', 'Design'],
        'offset-print' => ['অফসেট ছাপা', 'Offset printing'],
        'card-print' => ['কার্ড ও নিমন্ত্রণপত্র', 'Cards and invitations'],
        'banner' => ['ব্যানার ও ফ্লেক্স', 'Banners and flex'],
        'seal' => ['সিল ও রাবার স্ট্যাম্প', 'Seals and rubber stamps'],
        'gift-print' => ['মগ, টি-শার্ট ও গিফট প্রিন্ট', 'Mug, T-shirt and gift printing'],
        'event-photo' => ['অনুষ্ঠানের ছবি ও ভিডিও', 'Event photo and video'],
        'computer-service' => ['কম্পিউটার সার্ভিস', 'Computer services'],
    ];

    /** The categories each type of business does most, which come first in its list. */
    private const STARTER_FIRST = [
        'studio' => ['photo-print', 'passport-photo', 'photo-frame', 'lamination', 'design'],
        'computer_shop' => ['composing', 'printing', 'scanning', 'online-form', 'photocopy'],
        'photocopy_shop' => ['photocopy', 'printing', 'scanning', 'lamination', 'binding'],
        'printing_press' => ['offset-print', 'card-print', 'banner', 'binding', 'design'],
    ];

    /** @return list<string> */
    public static function businessTypes(): array
    {
        return RegisterShopRequest::BUSINESS_TYPES;
    }

    /** @return array<string, list<string>> */
    public static function suggestedCardsByType(): array
    {
        return self::SUGGESTED_CARDS;
    }

    /** @return list<string> */
    public static function suggestedCards(string $businessType): array
    {
        return self::SUGGESTED_CARDS[$businessType] ?? self::CARDS;
    }

    /** @return array<string, mixed> */
    public static function decode(mixed $json): array
    {
        $value = is_string($json) ? json_decode($json, true) : null;

        return is_array($value) ? $value : [];
    }

    /**
     * What the owner sees in the form, with sensible values where nothing has been saved yet.
     *
     * @return array<string, mixed>
     */
    public static function form(object $tenant): array
    {
        $settings = self::decode($tenant->settings);
        $profile = $settings['profile'] ?? [];
        $hours = $settings['hours'] ?? null;
        $days = [];
        foreach (self::DAYS as $day) {
            $row = is_array($hours) ? ($hours[$day] ?? null) : null;
            $days[$day] = [
                'closed' => is_array($hours) ? $row === null : $day === 'fri',
                'open' => $row['open'] ?? '09:00',
                'close' => $row['close'] ?? '20:00',
            ];
        }

        return [
            'name_bn' => $tenant->name_bn,
            'name_en' => $tenant->name_en,
            'business_type' => $tenant->business_type,
            'phone' => $profile['phone'] ?? null,
            'email' => $profile['email'] ?? null,
            'address_bn' => $profile['address_bn'] ?? null,
            'address_en' => $profile['address_en'] ?? null,
            'color' => $settings['branding']['color'] ?? 'blue',
            'show_hours' => is_array($hours),
            'hours' => $days,
            'cards' => self::cards($settings),
            'day_summary' => ($settings['summary']['send'] ?? true) !== false,
        ];
    }

    /**
     * The shop's own details for the top of a printed bill or receipt.
     *
     * @return array{phone: ?string, address_bn: ?string, address_en: ?string, logoUrl: ?string}
     */
    public static function letterhead(object $workspace): array
    {
        $settings = self::decode(DB::table('tenants')->where('id', $workspace->tenant_id)->value('settings'));
        $profile = $settings['profile'] ?? [];
        $logo = $settings['branding']['logo_file_id'] ?? null;

        return [
            'phone' => $profile['phone'] ?? null,
            'address_bn' => $profile['address_bn'] ?? null,
            'address_en' => $profile['address_en'] ?? null,
            'logoUrl' => is_int($logo) ? route('manage.logo', $workspace->slug).'?v='.$logo : null,
        ];
    }

    /**
     * The quick tasks the owner wants on the workspace, in order.
     *
     * @param  array<string, mixed>  $settings
     * @return list<string>
     */
    public static function cards(array $settings): array
    {
        $saved = $settings['dashboard']['cards'] ?? null;
        if (! is_array($saved)) {
            return self::CARDS;
        }
        $cards = array_values(array_intersect($saved, self::CARDS));

        return $cards === [] ? self::CARDS : $cards;
    }

    /**
     * What the workspace shows about the shop: colour, logo, contact and whether it is open now.
     * Returns null while the owner has not set anything up, so the page stays as it was.
     *
     * @return array{color: string, logoUrl: ?string, phone: ?string, hours: ?array{state: string, open: ?string, close: ?string}, cards: list<string>}|null
     */
    public static function overview(object $workspace, ?CarbonImmutable $now = null): ?array
    {
        $settings = self::decode(DB::table('tenants')->where('id', $workspace->tenant_id)->value('settings'));
        if ($settings === []) {
            return null;
        }
        $logo = $settings['branding']['logo_file_id'] ?? null;

        return [
            'color' => in_array($settings['branding']['color'] ?? null, self::COLORS, true) ? $settings['branding']['color'] : 'blue',
            'logoUrl' => is_int($logo) ? route('manage.logo', $workspace->slug).'?v='.$logo : null,
            'phone' => $settings['profile']['phone'] ?? null,
            'hours' => is_array($settings['hours'] ?? null) ? self::openState($settings['hours'], $now ?? CarbonImmutable::now(self::TIMEZONE)) : null,
            'cards' => self::cards($settings),
        ];
    }

    /**
     * @param  array<string, array{open: string, close: string}|null>  $hours
     * @return array{state: string, open: ?string, close: ?string}
     */
    public static function openState(array $hours, CarbonImmutable $now): array
    {
        $local = $now->setTimezone(self::TIMEZONE);
        $today = $hours[self::DAYS[($local->dayOfWeek + 1) % 7]] ?? null;
        if (! is_array($today)) {
            return ['state' => 'closed', 'open' => null, 'close' => null];
        }
        $time = $local->format('H:i');

        return [
            'state' => $time >= $today['open'] && $time < $today['close'] ? 'open' : 'closed',
            'open' => $today['open'],
            'close' => $today['close'],
        ];
    }

    public static function save(SaveShopSettingsRequest $request): void
    {
        $input = $request->validated();

        DB::transaction(function () use ($request, $input): void {
            $workspace = ShopManagementAccess::authorizeWrite($request, ownerOnly: true);
            $tenant = DB::table('tenants')->where('id', $workspace->tenant_id)->first(['name_bn', 'name_en', 'business_type', 'settings']);
            $before = self::decode($tenant->settings);
            $after = $before;

            $after['profile'] = [
                'phone' => $input['phone'] ?? null, 'email' => $input['email'] ?? null,
                'address_bn' => $input['address_bn'] ?? null, 'address_en' => $input['address_en'] ?? null,
            ];
            $after['branding'] = [...($before['branding'] ?? []), 'color' => $input['color']];
            $after['dashboard'] = ['cards' => array_values($input['cards'])];
            $after['hours'] = null;
            if ($input['show_hours']) {
                $after['hours'] = [];
                foreach (self::DAYS as $day) {
                    $row = $input['hours'][$day];
                    $after['hours'][$day] = $row['closed'] ? null : ['open' => $row['open'], 'close' => $row['close']];
                }
            }

            // Sent until the owner says otherwise, so a shop that never chose has nothing stored.
            $sends = ($before['summary']['send'] ?? true) !== false;
            $wanted = (bool) ($input['day_summary'] ?? $sends);
            if ($wanted !== $sends) {
                $after['summary'] = ['send' => $wanted];
            }

            $columns = ['name_bn' => $input['name_bn'], 'name_en' => $input['name_en'] ?? null, 'business_type' => $input['business_type']];
            $changed = array_keys(array_diff_assoc($columns, (array) $tenant));
            foreach (['profile', 'branding', 'hours', 'dashboard', 'summary'] as $part) {
                if (($before[$part] ?? null) != ($after[$part] ?? null)) {
                    $changed[] = $part;
                }
            }
            if ($changed === []) {
                return;
            }

            DB::table('tenants')->where('id', $workspace->tenant_id)->update([
                ...$columns, 'settings' => json_encode($after, JSON_THROW_ON_ERROR), 'updated_at' => now(),
            ]);
            AuditLog::append('shop.settings_updated', 'tenant', $workspace->tenant_id, $workspace->tenant_id, $request->user()->getKey(), ['fields' => $changed]);
        }, 3);
    }

    /**
     * Re-encodes the picture as a small PNG, so nothing but pixels is kept from the upload.
     */
    public static function storeLogo(Request $request, UploadedFile $upload): void
    {
        $bytes = self::smallPng($upload);
        $disk = Storage::disk(self::LOGO_DISK);
        $key = null;
        $old = null;

        try {
            DB::transaction(function () use ($request, $bytes, $disk, &$key, &$old): void {
                $workspace = ShopManagementAccess::authorizeWrite($request, ownerOnly: true);
                $settings = self::decode(DB::table('tenants')->where('id', $workspace->tenant_id)->value('settings'));
                $key = $workspace->tenant_id.'/logo-'.Str::random(32).'.png';
                $disk->put($key, $bytes);
                $now = now();
                $id = DB::table('files')->insertGetId([
                    'tenant_id' => $workspace->tenant_id, 'upload_session_id' => null, 'storage_key' => $key,
                    'original_name' => 'logo.png', 'mime' => 'image/png', 'size_bytes' => strlen($bytes), 'sha256' => hash('sha256', $bytes),
                    'scan_status' => 'clean', 'sensitivity' => 'private', 'expires_at' => null,
                    'metadata' => json_encode(['purpose' => 'shop_logo'], JSON_THROW_ON_ERROR), 'created_at' => $now, 'updated_at' => $now,
                ]);
                $old = self::dropLogoRow($workspace->tenant_id, $settings['branding']['logo_file_id'] ?? null);
                $settings['branding'] = [...($settings['branding'] ?? []), 'logo_file_id' => $id];
                DB::table('tenants')->where('id', $workspace->tenant_id)->update(['settings' => json_encode($settings, JSON_THROW_ON_ERROR), 'updated_at' => $now]);
                AuditLog::append('shop.logo_changed', 'tenant', $workspace->tenant_id, $workspace->tenant_id, $request->user()->getKey(), ['file_id' => $id]);
            }, 3);
        } catch (\Throwable $error) {
            if ($key !== null) {
                $disk->delete($key);
            }

            throw $error;
        }

        if ($old !== null) {
            $disk->delete($old);
        }
    }

    public static function removeLogo(Request $request): void
    {
        $old = null;
        DB::transaction(function () use ($request, &$old): void {
            $workspace = ShopManagementAccess::authorizeWrite($request, ownerOnly: true);
            $settings = self::decode(DB::table('tenants')->where('id', $workspace->tenant_id)->value('settings'));
            $id = $settings['branding']['logo_file_id'] ?? null;
            if ($id === null) {
                return;
            }
            $old = self::dropLogoRow($workspace->tenant_id, $id);
            $settings['branding']['logo_file_id'] = null;
            DB::table('tenants')->where('id', $workspace->tenant_id)->update(['settings' => json_encode($settings, JSON_THROW_ON_ERROR), 'updated_at' => now()]);
            AuditLog::append('shop.logo_removed', 'tenant', $workspace->tenant_id, $workspace->tenant_id, $request->user()->getKey(), []);
        }, 3);

        if ($old !== null) {
            Storage::disk(self::LOGO_DISK)->delete($old);
        }
    }

    /**
     * The stored logo of a shop as `[bytes, sha256]`, or null when there is none.
     *
     * @return array{0: string, 1: string}|null
     */
    public static function logo(int $tenantId): ?array
    {
        $id = self::decode(DB::table('tenants')->where('id', $tenantId)->value('settings'))['branding']['logo_file_id'] ?? null;
        $file = is_int($id) ? DB::table('files')->where('tenant_id', $tenantId)->where('id', $id)->first(['storage_key', 'sha256']) : null;
        $disk = Storage::disk(self::LOGO_DISK);

        return $file !== null && $disk->exists($file->storage_key) ? [$disk->get($file->storage_key), $file->sha256] : null;
    }

    /**
     * The starter categories, those of the shop's business type first, with a flag for those the shop already has
     * (by code, or by the same Bangla name when the shop wrote its own).
     *
     * @return list<array{code: string, name_bn: string, name_en: string, exists: bool}>
     */
    public static function starterCategories(int $tenantId, string $businessType): array
    {
        $existing = DB::table('service_categories')->where('tenant_id', $tenantId)->get(['code', 'name_bn']);
        $codes = array_values(array_unique([...(self::STARTER_FIRST[$businessType] ?? []), ...array_keys(self::STARTER_CATEGORIES)]));

        return array_map(function (string $code) use ($existing): array {
            [$nameBn, $nameEn] = self::STARTER_CATEGORIES[$code];

            return [
                'code' => $code, 'name_bn' => $nameBn, 'name_en' => $nameEn,
                'exists' => $existing->contains('code', $code) || $existing->contains('name_bn', $nameBn),
            ];
        }, $codes);
    }

    /** Adds the starter categories that are missing, and returns how many were added. */
    public static function addStarterCategories(Request $request): int
    {
        return DB::transaction(function () use ($request): int {
            $workspace = ShopManagementAccess::authorizeWrite($request, ownerOnly: true);
            $type = DB::table('tenants')->where('id', $workspace->tenant_id)->value('business_type');
            $added = self::insertMissingCategories($workspace->tenant_id, $type);
            if ($added === []) {
                return 0;
            }
            AuditLog::append('shop.starter_categories_added', 'tenant', $workspace->tenant_id, $workspace->tenant_id, $request->user()->getKey(), [
                'business_type' => $type, 'codes' => $added,
            ]);

            return count($added);
        }, 3);
    }

    /**
     * Writes the starter categories the shop lacks after the ones it has. The caller holds the transaction.
     *
     * @return list<string> the codes that were added
     */
    public static function insertMissingCategories(int $tenantId, string $businessType): array
    {
        $missing = array_values(array_filter(self::starterCategories($tenantId, $businessType), fn (array $row): bool => ! $row['exists']));
        $order = (int) DB::table('service_categories')->where('tenant_id', $tenantId)->max('sort_order');
        $now = now();
        foreach ($missing as $index => $row) {
            DB::table('service_categories')->insert([
                'tenant_id' => $tenantId, 'code' => $row['code'], 'name_bn' => $row['name_bn'], 'name_en' => $row['name_en'],
                'sort_order' => $order + 10 * ($index + 1), 'active' => true, 'created_at' => $now, 'updated_at' => $now,
            ]);
        }

        return array_column($missing, 'code');
    }

    private static function dropLogoRow(int $tenantId, mixed $fileId): ?string
    {
        if (! is_int($fileId)) {
            return null;
        }
        $row = DB::table('files')->where('tenant_id', $tenantId)->where('id', $fileId)->first(['storage_key']);
        DB::table('files')->where('tenant_id', $tenantId)->where('id', $fileId)->delete();

        return $row?->storage_key;
    }

    private static function smallPng(UploadedFile $upload): string
    {
        if (! function_exists('imagecreatefromstring')) {
            throw new RuntimeException('The image library is not available on this server.');
        }
        $source = @imagecreatefromstring((string) file_get_contents($upload->getPathname()));
        if ($source === false) {
            throw ValidationException::withMessages(['logo' => __('shop_management.logo_unreadable')]);
        }
        $width = imagesx($source);
        $height = imagesy($source);
        $scale = min(1, self::LOGO_SIDE / max($width, $height));
        $target = imagecreatetruecolor(max(1, (int) round($width * $scale)), max(1, (int) round($height * $scale)));
        imagealphablending($target, false);
        imagesavealpha($target, true);
        imagefill($target, 0, 0, (int) imagecolorallocatealpha($target, 255, 255, 255, 127));
        imagecopyresampled($target, $source, 0, 0, 0, 0, imagesx($target), imagesy($target), $width, $height);
        ob_start();
        imagepng($target, null, 9);
        $png = (string) ob_get_clean();

        return $png;
    }
}
