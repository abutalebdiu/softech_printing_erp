<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class PlatformCustomerListTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_only_a_shop_reviewer_can_see_the_customer_list(): void
    {
        $this->actingAs(User::factory()->create())->get(route('admin.customers.index'))->assertForbidden();
    }

    public function test_reviewer_finds_customers_by_district_and_upazila(): void
    {
        $this->withoutVite();
        $dhaka = (int) DB::table('districts')->where('name_en', 'Dhaka')->value('id');
        $mirpur = (int) DB::table('upazilas')->where('district_id', $dhaka)->where('name_en', 'Mirpur')->value('id');
        $savar = (int) DB::table('upazilas')->where('district_id', $dhaka)->where('name_en', 'Savar')->value('id');
        User::factory()->create(['name' => 'In Mirpur', 'district_id' => $dhaka, 'upazila_id' => $mirpur]);
        User::factory()->create(['name' => 'In Savar', 'district_id' => $dhaka, 'upazila_id' => $savar]);
        $this->signInReviewer();

        $this->get(route('admin.customers.index', ['district' => $dhaka]))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('PlatformCustomers', shouldExist: false)->has('customers.data', 2)
            ->where('districtCounts.0.total', 2));
        $this->get(route('admin.customers.index', ['district' => $dhaka, 'upazila' => $mirpur]))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('customers.data', 1)->where('customers.data.0.name', 'In Mirpur')->where('customers.data.0.upazila_en', 'Mirpur'));
        $this->get(route('admin.customers.index', ['q' => 'in savar']))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('customers.data', 1));
    }

    private function signInReviewer(): void
    {
        $authenticator = new Google2FA;
        $secret = $authenticator->generateSecretKey();
        $reviewer = User::factory()->create(['platform_shop_reviewer' => true, 'two_factor_secret' => $secret]);

        $this->actingAs($reviewer)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $authenticator->getCurrentOtp($secret)]);
        $this->actingAs($reviewer->fresh());
    }
}
