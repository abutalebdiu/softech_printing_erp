<?php

namespace Tests\Feature;

use App\Http\Requests\SavePrintRatesRequest;
use App\Models\User;
use App\PrintBills;
use App\PrintRateCards;
use App\PurchaseInventory;
use App\ServiceFields;
use App\ShopDefaults;
use App\ShopSettings;
use App\TemplatePresets;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use PHPUnit\Framework\Attributes\DataProvider;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class ShopDefaultsTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_approving_a_shop_gives_it_every_service_and_the_prices_and_stock_of_its_type_once(): void
    {
        [$shop] = $this->registerShop('studio');
        $this->assertDatabaseCount('services', 0);
        $authenticator = new Google2FA;
        $secret = $authenticator->generateSecretKey();
        $reviewer = User::factory()->create(['platform_shop_reviewer' => true, 'two_factor_secret' => $secret]);
        $this->actingAs($reviewer)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $authenticator->getCurrentOtp($secret)])->assertRedirect();
        $this->actingAs($reviewer->fresh());

        $this->post(route('admin.shops.verify', $shop->slug), ['reviewed' => true])->assertRedirect();
        $this->post(route('admin.shops.verify', $shop->slug), ['reviewed' => true])->assertRedirect();

        // Every category, with the ones a studio does most first.
        $codes = DB::table('service_categories')->where('tenant_id', $shop->id)->orderBy('sort_order')->pluck('code')->all();
        $this->assertSame(['photo-print', 'passport-photo', 'photo-frame', 'lamination', 'design'], array_slice($codes, 0, 5));
        $this->assertEqualsCanonicalizing(array_keys(ShopSettings::STARTER_CATEGORIES), $codes);
        $this->assertDatabaseHas('services', ['tenant_id' => $shop->id, 'code' => 'passport-4', 'unit' => 'job', 'is_public' => false, 'active' => true]);
        $this->assertDatabaseHas('services', ['tenant_id' => $shop->id, 'code' => 'copy-a4']);
        $this->assertDatabaseHas('products', ['tenant_id' => $shop->id, 'sku' => 'PHOTO-4R', 'unit' => 'pack']);
        $this->assertSame(count(TemplatePresets::all()), DB::table('templates')->where('tenant_id', $shop->id)->count());
        $this->assertSame('5.00', PrintBills::prices($shop->id)['A4_bw']);
        $this->assertSame(1, PrintRateCards::current($shop->id)['version']);
        $this->assertSame(1, DB::table('audit_logs')->where('tenant_id', $shop->id)->where('event_code', 'shop.defaults_added')->count());
    }

    #[DataProvider('businessTypes')]
    public function test_every_default_passes_the_rules_of_the_form_it_fills(string $type): void
    {
        [$shop, $owner] = $this->registerShop($type);

        DB::transaction(fn () => ShopDefaults::add($shop->id, $owner->id));

        $services = DB::table('services')->where('tenant_id', $shop->id)->get();
        foreach (DB::table('service_categories')->where('tenant_id', $shop->id)->pluck('id') as $category) {
            $this->assertTrue($services->contains('category_id', $category), "A category of $type has no service.");
        }
        foreach ($services as $service) {
            $this->assertTrue(Validator::make([...(array) $service, 'base_price' => (string) $service->base_price], ServiceFields::RULES)->passes(), $service->code);
            $this->assertLessThanOrEqual(32, strlen($service->code));
        }

        $products = DB::table('products')->where('tenant_id', $shop->id)->get();
        $this->assertNotEmpty($products);
        foreach ($products as $product) {
            $this->assertContains($product->unit, PurchaseInventory::UNITS);
        }
        // MySQL keeps the keys of a JSON object in its own order.
        $this->assertEqualsCanonicalizing(PrintBills::kinds(), array_keys(PrintBills::prices($shop->id)));

        $card = PrintRateCards::current($shop->id)['rules'];
        // The form sends no binding codes; they are given when the card is saved.
        $form = [
            ...$card, 'version' => 1, 'urgent_percent' => $card['urgent']['percent'], 'urgent_flat' => $card['urgent']['flat'],
            'binding' => array_map(fn (array $row): array => array_diff_key($row, ['code' => true]), $card['binding']),
        ];
        $this->assertTrue(Validator::make($form, (new SavePrintRatesRequest)->rules())->passes());
    }

    /** @return array<string, array{string}> */
    public static function businessTypes(): array
    {
        return array_combine(array_keys(ShopSettings::suggestedCardsByType()), array_map(
            fn (string $type): array => [$type], array_keys(ShopSettings::suggestedCardsByType()),
        ));
    }

    public function test_adding_again_keeps_what_the_shop_changed(): void
    {
        [$shop, $owner] = $this->registerShop('photocopy_shop');
        ShopDefaults::add($shop->id, $owner->id);
        DB::table('services')->where('tenant_id', $shop->id)->where('code', 'copy-a4')->update(['base_price' => '1.50']);
        DB::table('tenants')->where('id', $shop->id)->update(['settings' => json_encode(['print_prices' => ['A4_bw' => '3.00']])]);
        $count = DB::table('services')->where('tenant_id', $shop->id)->count();

        ShopDefaults::add($shop->id, $owner->id);

        $this->assertSame($count, DB::table('services')->where('tenant_id', $shop->id)->count());
        $this->assertEquals('1.50', DB::table('services')->where('tenant_id', $shop->id)->where('code', 'copy-a4')->value('base_price'));
        $this->assertSame(['A4_bw' => '3.00'], PrintBills::prices($shop->id));
        $this->assertSame(1, DB::table('print_rate_cards')->where('tenant_id', $shop->id)->count());
    }

    public function test_a_shop_approved_earlier_is_given_what_it_lacks_and_keeps_its_own(): void
    {
        [$shop] = $this->registerShop('studio');
        DB::table('tenants')->where('id', $shop->id)->update(['status' => 'active']);
        $now = now();
        $own = DB::table('service_categories')->insertGetId([
            'tenant_id' => $shop->id, 'code' => 'c1', 'name_bn' => 'ফটোকপি', 'active' => true, 'created_at' => $now, 'updated_at' => $now,
        ]);
        DB::table('service_categories')->insert([
            'tenant_id' => $shop->id, 'code' => 'seal', 'name_bn' => 'সিল', 'active' => false, 'archived_at' => $now, 'created_at' => $now, 'updated_at' => $now,
        ]);
        DB::table('services')->insert([
            'tenant_id' => $shop->id, 'category_id' => $own, 'code' => 's1', 'name_bn' => 'A4 ফটোকপি (এক পিঠ)', 'unit' => 'page',
            'base_price' => '1.00', 'created_at' => $now, 'updated_at' => $now,
        ]);

        (require database_path('migrations/2026_12_30_122623_add_default_services_to_existing_shops.php'))->up();

        // Its own "Photocopy" takes the photocopy services, and the service it already wrote is not doubled.
        $this->assertDatabaseMissing('service_categories', ['tenant_id' => $shop->id, 'code' => 'photocopy']);
        $this->assertDatabaseHas('services', ['tenant_id' => $shop->id, 'category_id' => $own, 'code' => 'copy-a3']);
        $this->assertDatabaseMissing('services', ['tenant_id' => $shop->id, 'code' => 'copy-a4']);
        // An archived category stays archived and empty.
        $this->assertDatabaseMissing('services', ['tenant_id' => $shop->id, 'code' => 'seal-round']);
        $this->assertSame(count(ShopSettings::STARTER_CATEGORIES), DB::table('service_categories')->where('tenant_id', $shop->id)->count());
        $this->assertDatabaseHas('audit_logs', ['tenant_id' => $shop->id, 'event_code' => 'shop.default_services_added']);
    }

    /** @return array{object, User} */
    private function registerShop(string $type): array
    {
        $owner = User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'name_bn' => 'নমুনা দোকান', 'slug' => 'demo-shop', 'business_type' => $type, 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertRedirect();

        return [DB::table('tenants')->where('slug', 'demo-shop')->firstOrFail(), $owner];
    }
}
