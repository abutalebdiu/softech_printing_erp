<?php

namespace Tests\Support;

use App\Models\User;
use App\TenantRoles;
use App\TransferCounter;
use App\UploadMalwareScanner;
use Carbon\CarbonImmutable;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;

/** A shop with counter QRs that take print orders, for the tests of orders and of the PCs that print them. */
trait PrintShop
{
    private function openPrintShop(): void
    {
        $this->withoutVite();
        Storage::set('transfer', Storage::fake('transfer-orders-'.getmypid(), ['throw' => true]));
        // Noon in Dhaka, so that a test that travels a few hours stays on the same day unless it means to leave it.
        $this->travelTo(CarbonImmutable::parse('2026-12-28 12:00', 'Asia/Dhaka'));
        $scanner = $this->mock(UploadMalwareScanner::class);
        $scanner->shouldReceive('available')->andReturn(true);
        $scanner->shouldReceive('scan')->andReturn(true);
    }

    /** @param list<string> $modules @return array{User, int, int} */
    private function shop(string $slug, array $modules = ['M11', 'M14']): array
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
            'branch_limit' => 2, 'staff_limit' => 9, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDays(10),
            'terms_snapshot' => json_encode(['modules' => $modules]), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return [$owner, $tenant, $branch];
    }

    private function branch(int $tenant, string $code): int
    {
        return DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => $code, 'name_bn' => 'অন্য শাখা', 'status' => 'active',
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function member(int $tenant, int $branch, string $role): User
    {
        $user = User::factory()->create();
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $user->id, 'all_branches' => false, 'status' => 'active',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);

        return $user;
    }

    /** Leaves the owner signed in at that branch. @return array{id: int, url: string, code: string} */
    private function makeCounter(User $owner, int $tenant, int $branch, string $name = 'কাউন্টার ১'): array
    {
        $this->actingAs($owner)->withSession(['workspace_branch' => $branch])->post(route('transfer.counters.store'), ['name' => $name])
            ->assertRedirect(route('transfer.studio'))->assertSessionHasNoErrors();
        $counter = DB::table('upload_counters')->where('tenant_id', $tenant)->where('branch_id', $branch)->where('name', $name)->first();

        return ['id' => (int) $counter->id, 'url' => TransferCounter::url($counter), 'code' => TransferCounter::code($counter)];
    }

    /** @return array{id: int, url: string, code: string} */
    private function printCounter(User $owner, int $tenant, int $branch, string $name = 'কাউন্টার ১'): array
    {
        $counter = $this->makeCounter($owner, $tenant, $branch, $name);
        $this->post(route('transfer.counters.mode', $counter['id']), ['mode' => 'print'])->assertSessionHasNoErrors();

        return $counter;
    }

    /** The counter with the code of the day it is now. @param array{id: int, url: string, code: string} $counter */
    private function today(array $counter): array
    {
        return [...$counter, 'code' => TransferCounter::code(DB::table('upload_counters')->find($counter['id']))];
    }

    private function becomeGuest(): void
    {
        Auth::logout();
        session()->flush();
    }

    /**
     * @param  array{id: int, url: string, code: string}  $counter
     * @param  list<UploadedFile>|null  $documents
     * @param  array<string, mixed>  $extra
     */
    private function send(array $counter, ?array $documents = null, array $extra = []): TestResponse
    {
        return $this->post($counter['url'], [
            'upload_code' => $counter['code'], 'batch' => bin2hex(random_bytes(16)), 'customer_name' => 'করিম',
            'documents' => $documents ?? [$this->png()], ...$extra,
        ]);
    }

    private function png(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('ছবি.png', base64_decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=',
            true,
        ));
    }

    private function pdf(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('আবেদন.pdf', "%PDF-1.4\n%%EOF\n");
    }
}
