<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use RuntimeException;
use Spatie\Permission\Models\Permission;
use Tests\TestCase;

class PlatformShopVerificationTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_shop_owner_cannot_use_platform_shop_review(): void
    {
        [$owner, $shop] = $this->registerShop();
        setPermissionsTeamId($shop->id);

        try {
            $owner->givePermissionTo(Permission::create(['name' => 'review-shops', 'guard_name' => 'web']));
            $this->actingAs($owner)->get(route('admin.shops.index'))->assertForbidden();
            $this->post(route('admin.shops.verify', $shop->slug), ['reviewed' => true])->assertForbidden();
        } finally {
            setPermissionsTeamId(null);
            $owner->unsetRelation('roles')->unsetRelation('permissions');
        }

        $this->assertDatabaseHas('tenants', ['id' => $shop->id, 'status' => 'pending', 'verified_at' => null]);
    }

    public function test_reviewer_needs_a_second_factor_to_read_or_approve(): void
    {
        $this->withoutVite();
        [, $shop] = $this->registerShop();
        [$reviewer] = $this->reviewer();

        $this->actingAs($reviewer)->get(route('admin.shops.index'))->assertRedirect(route('admin.two-factor.show'));
        $this->post(route('admin.shops.verify', $shop->slug), ['reviewed' => true])->assertRedirect(route('admin.two-factor.show'));
        $this->get(route('admin.two-factor.show'))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('PlatformVerification', shouldExist: false)->where('hasAuthenticator', true));

        $this->assertDatabaseMissing('audit_logs', ['tenant_id' => $shop->id, 'event_code' => 'tenant.verified']);
    }

    public function test_reviewer_with_second_factor_can_activate_a_shop_once(): void
    {
        $this->withoutVite();
        [$owner, $shop] = $this->registerShop();
        [$reviewer, $code] = $this->reviewer();
        $otherBranch = DB::table('branches')->where('tenant_id', $shop->id)->value('id');

        $this->actingAs($reviewer)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])
            ->assertRedirect(route('admin.shops.index'));
        $this->actingAs($reviewer->fresh());
        $this->get(route('admin.shops.index'))->assertInertia(fn (AssertableInertia $page) => $page
            ->component('PlatformShops', shouldExist: false)->has('shops.data', 1));
        $this->get(route('admin.shops.show', $shop->slug))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shop.registrant_email', $owner->email)->where('shop.status', 'pending'));

        $this->from(route('admin.shops.show', $shop->slug))->post(route('admin.shops.verify', $shop->slug), [])
            ->assertSessionHasErrors('reviewed');
        $this->post(route('admin.shops.verify', $shop->slug), ['reviewed' => true])
            ->assertRedirect(route('admin.shops.show', $shop->slug));
        $this->post(route('admin.shops.verify', $shop->slug), ['reviewed' => true])
            ->assertRedirect(route('admin.shops.show', $shop->slug));

        $this->assertDatabaseHas('tenants', ['id' => $shop->id, 'status' => 'active']);
        $this->assertNotNull(DB::table('tenants')->where('id', $shop->id)->value('verified_at'));
        $events = DB::table('audit_logs')->where('tenant_id', $shop->id)->where('event_code', 'tenant.verified');
        $this->assertSame(1, $events->count());
        $this->assertSame($reviewer->id, $events->value('user_id'));

        $this->actingAs($owner)->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page
            ->has('branches', 1)->where('branches.0.id', $otherBranch));
    }

    public function test_with_the_second_factor_switched_off_platform_access_alone_opens_the_platform(): void
    {
        config(['security.platform_two_factor' => false]);
        [, $shop] = $this->registerShop();

        $this->actingAs(User::factory()->create())->post(route('admin.shops.verify', $shop->slug), ['reviewed' => true])->assertForbidden();
        $this->actingAs(User::factory()->create(['platform_shop_reviewer' => true]))
            ->post(route('admin.shops.verify', $shop->slug), ['reviewed' => true])
            ->assertRedirect(route('admin.shops.show', $shop->slug));

        $this->assertDatabaseHas('tenants', ['id' => $shop->id, 'status' => 'active']);
    }

    public function test_authenticator_code_is_single_use_and_confirmation_expires(): void
    {
        $this->withoutVite();
        [$reviewer, $code] = $this->reviewer();

        $this->actingAs($reviewer)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])
            ->assertRedirect(route('admin.shops.index'));
        $this->actingAs($reviewer->fresh())->get(route('admin.shops.index'))->assertOk();
        $this->travel(16)->minutes();
        $this->get(route('admin.shops.index'))->assertRedirect(route('admin.two-factor.show'));
        $this->travelBack();

        $this->flushSession()->from(route('admin.two-factor.show'))
            ->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])
            ->assertSessionHasErrors('authenticator_code')->assertSessionMissing('_old_input.authenticator_code');
        $this->get(route('admin.shops.index'))->assertRedirect(route('admin.two-factor.show'));
    }

    public function test_authenticator_challenge_limits_attempts(): void
    {
        [$reviewer] = $this->reviewer();
        $this->actingAs($reviewer);

        for ($attempt = 0; $attempt < 6; $attempt++) {
            $this->post(route('admin.two-factor.confirm'), ['authenticator_code' => 'invalid'])
                ->assertSessionHasErrors('authenticator_code');
        }

        $this->post(route('admin.two-factor.confirm'), ['authenticator_code' => 'invalid'])->assertTooManyRequests();
    }

    public function test_rotating_or_revoking_access_invalidates_an_existing_confirmation(): void
    {
        [$reviewer, $code] = $this->reviewer();

        $this->actingAs($reviewer)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])
            ->assertRedirect(route('admin.shops.index'));

        $this->artisan('platform:shop-review', ['action' => 'rotate', 'email' => $reviewer->email])->assertSuccessful();
        $this->actingAs($reviewer->fresh())->get(route('admin.shops.index'))->assertRedirect(route('admin.two-factor.show'));

        $this->artisan('platform:shop-review', ['action' => 'revoke', 'email' => $reviewer->email])->assertSuccessful();
        $this->actingAs($reviewer->fresh())->get(route('admin.shops.index'))->assertForbidden();
    }

    public function test_console_can_provision_only_active_verified_accounts_and_encrypts_the_secret(): void
    {
        $unverified = User::factory()->unverified()->create();
        $user = User::factory()->create();

        $this->artisan('platform:shop-review', ['action' => 'grant', 'email' => $unverified->email])->assertFailed();
        $this->artisan('platform:shop-review', ['action' => 'grant', 'email' => $user->email])->assertSuccessful();

        $enrolled = $user->fresh();
        $ciphertext = DB::table('users')->where('id', $user->id)->value('two_factor_secret');
        $this->assertFalse($unverified->fresh()->platform_shop_reviewer);
        $this->assertTrue($enrolled->platform_shop_reviewer);
        $this->assertNull($enrolled->two_factor_confirmed_at);
        $this->assertNotEmpty($enrolled->two_factor_secret);
        $this->assertNotSame($enrolled->two_factor_secret, $ciphertext);
        $this->assertArrayNotHasKey('two_factor_secret', $enrolled->toArray());
        $this->assertDatabaseHas('audit_logs', ['tenant_id' => null, 'event_code' => 'platform.shop_review.granted', 'subject_ref' => (string) $user->id]);
    }

    public function test_shop_status_rolls_back_when_verification_cannot_be_audited(): void
    {
        [, $shop] = $this->registerShop();
        [$reviewer, $code] = $this->reviewer();
        $this->actingAs($reviewer)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $code])->assertRedirect();
        $this->actingAs($reviewer->fresh());

        DB::listen(function (QueryExecuted $query): void {
            if (in_array('tenant.verified', $query->bindings, true)) {
                throw new RuntimeException('Audit write failed');
            }
        });

        $this->post(route('admin.shops.verify', $shop->slug), ['reviewed' => true])->assertServerError();

        $this->assertDatabaseHas('tenants', ['id' => $shop->id, 'status' => 'pending', 'verified_at' => null]);
    }

    /** @return array{User, object} */
    private function registerShop(): array
    {
        $owner = User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'name_bn' => 'নমুনা স্টুডিও',
            'slug' => 'demo-studio',
            'business_type' => 'studio',
            'branch_name_bn' => 'প্রধান শাখা',
        ])->assertRedirect();

        return [$owner, DB::table('tenants')->where('slug', 'demo-studio')->firstOrFail()];
    }

    /** @return array{User, string} */
    private function reviewer(): array
    {
        $authenticator = new Google2FA;
        $secret = $authenticator->generateSecretKey();
        $reviewer = User::factory()->create(['platform_shop_reviewer' => true, 'two_factor_secret' => $secret]);

        return [$reviewer, $authenticator->getCurrentOtp($secret)];
    }
}
