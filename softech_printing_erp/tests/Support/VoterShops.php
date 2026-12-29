<?php

namespace Tests\Support;

use App\Models\User;
use App\TenantRoles;
use App\VoterSlips;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use PragmaRX\Google2FA\Google2FA;

/** Shops, staff and authorizations for the tests of the voter slip module. */
trait VoterShops
{
    private function revoke(int $tenant): void
    {
        DB::table('audit_logs')->insert([
            'tenant_id' => $tenant, 'user_id' => null, 'event_code' => VoterSlips::REVOKED, 'subject_type' => VoterSlips::AUTHORIZATION,
            'subject_ref' => (string) $tenant, 'request_id' => (string) Str::uuid(), 'created_at' => now(),
            'changes' => json_encode(['reason' => 'The Commission withdrew the permission']),
        ]);
    }

    private function record(int $tenant, string $from, string $to, int $retention = 30): void
    {
        DB::table('audit_logs')->insert([
            'tenant_id' => $tenant, 'user_id' => null, 'event_code' => VoterSlips::RECORDED, 'subject_type' => VoterSlips::AUTHORIZATION,
            'subject_ref' => (string) $tenant, 'request_id' => (string) Str::uuid(), 'created_at' => now(),
            'changes' => json_encode([
                'reference' => 'TEST-REF-001', 'authority' => 'Test Election Office', 'election' => 'Test Election 2099',
                'scope' => 'Test area only', 'valid_from' => $from, 'valid_to' => $to, 'retention_days' => $retention,
            ]),
        ]);
    }

    /** @return array{User, int, int} */
    private function shop(string $slug): array
    {
        [$tenant, $branch, $owner] = $this->shopWithOwner($slug);

        return [$owner, $tenant, $branch];
    }

    /** @return array{int, int, User} */
    private function shopWithOwner(string $slug): array
    {
        $owner = User::factory()->create();
        $this->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertRedirect();
        $tenant = DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = DB::table('branches')->where('tenant_id', $tenant)->value('id');
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00', 'term_days' => 30,
            'branch_limit' => 1, 'staff_limit' => 5, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDay(),
            'terms_snapshot' => json_encode(['modules' => ['M02']]), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return [$tenant, $branch, $owner];
    }

    private function addStaff(User $user, int $tenant, int $branch, string $role): void
    {
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'user_id' => $user->id, 'branch_id' => $branch, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);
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
