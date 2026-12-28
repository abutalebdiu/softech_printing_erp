<?php

namespace Tests\Feature;

use App\Models\User;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class PhotoWorkspaceTest extends TestCase
{
    use LazilyRefreshDatabase;

    public function test_guest_can_open_the_local_photo_editor_in_both_languages(): void
    {
        $this->withoutVite();
        $url = route('photo.free');
        $this->get(route('home'))->assertSee($url);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->component('PhotoWorkspace', shouldExist: false)->where('locale', 'bn')->where('shop', null)->where('printSheets', false)
            ->where('segmentationBase', asset('segmentation')));
        $this->withCookie('app_locale', 'en')->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->where('locale', 'en')->where('printSheets', false));
        $this->post($url)->assertMethodNotAllowed();
        $this->get(route('photo.studio'))->assertRedirect(route('login'));
    }

    public function test_studio_requires_a_selected_branch_and_an_effective_m03_term(): void
    {
        $this->withoutVite();
        [, $tenant, $branch] = $this->shop('photo-shop', ['M02']);
        $url = route('photo.studio');
        $this->get($url)->assertNotFound();
        $this->withSession(['workspace_branch' => $branch])->get($url)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.photoStudio', null));

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M03']])]);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->component('PhotoWorkspace', shouldExist: false)->where('shop.name_bn', 'পরীক্ষার দোকান')->where('printSheets', true)
            ->where('segmentationBase', asset('segmentation')));
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.photoStudio', $url));
        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['ends_at' => now()]);
        $this->get($url)->assertForbidden();
    }

    public function test_studio_checks_role_and_membership_in_the_selected_tenant(): void
    {
        $this->withoutVite();
        [, $tenant, $branch] = $this->shop('operator-photo', ['M03']);
        [, $other, $foreignBranch] = $this->shop('foreign-photo', ['M03']);
        $staff = User::factory()->create();
        $this->employee($staff, $tenant, $branch, 'operator');
        $this->employee($staff, $other, $foreignBranch, 'cashier');
        $url = route('photo.studio');
        $this->actingAs($staff)->withSession(['workspace_branch' => $branch])->get($url)->assertOk();
        $this->withSession(['workspace_branch' => $foreignBranch])->get($url)->assertForbidden();
        $this->get(route('dashboard'))->assertInertia(fn (AssertableInertia $page) => $page->where('shopMenu.urls.photoStudio', null));
        DB::table('memberships')->where('tenant_id', $tenant)->where('user_id', $staff->id)->update(['status' => 'suspended']);
        $this->withSession(['workspace_branch' => $branch])->get($url)->assertNotFound();
    }

    public function test_studio_lists_only_clean_unexpired_images_received_in_the_selected_branch(): void
    {
        $this->withoutVite();
        [, $other, $foreignBranch] = $this->shop('photo-qr-other', ['M03', 'M11']);
        [, $tenant, $branch] = $this->shop('photo-qr', ['M03']);
        $url = route('photo.studio');
        $this->withSession(['workspace_branch' => $branch])->get($url)->assertInertia(fn (AssertableInertia $page) => $page->where('transferUrl', null)->where('received', null));
        $this->get(route('photo.free'))->assertInertia(fn (AssertableInertia $page) => $page->where('transferUrl', null)->where('received', null));

        DB::table('subscriptions')->where('tenant_id', $tenant)->update(['terms_snapshot' => json_encode(['modules' => ['M03', 'M11']])]);
        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->where('transferUrl', route('transfer.studio'))->where('received', []));

        $session = $this->uploadSession($tenant, $branch);
        $second = DB::table('branches')->insertGetId([
            'tenant_id' => $tenant, 'code' => 'SECOND', 'name_bn' => 'দ্বিতীয় শাখা', 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $secondSession = $this->uploadSession($tenant, $second);
        $foreignSession = $this->uploadSession($other, $foreignBranch);
        $visible = $this->receivedFile($tenant, $session, 'আমার ছবি.jpg', 'image/jpeg');
        $this->receivedFile($tenant, $session, 'নথি.pdf', 'application/pdf');
        $this->receivedFile($tenant, $session, 'scan-pending.png', 'image/png', scan: 'pending');
        $this->receivedFile($tenant, $session, 'old.png', 'image/png', expires: now()->subMinute());
        $this->receivedFile($tenant, $session, 'deleted.png', 'image/png', deleted: true);
        $this->receivedFile($tenant, $secondSession, 'other-branch.png', 'image/png');
        $this->receivedFile($other, $foreignSession, 'other-shop.png', 'image/png');

        $this->get($url)->assertInertia(fn (AssertableInertia $page) => $page
            ->has('received', 1)->where('received.0.id', $visible)->where('received.0.name', 'আমার ছবি.jpg')
            ->where('received.0.previewUrl', route('transfer.preview', $visible))->missing('received.0.storage_key'));
    }

    public function test_received_list_query_count_does_not_grow_with_files_and_is_capped_at_twelve(): void
    {
        $this->withoutVite();
        [, $tenant, $branch] = $this->shop('photo-qr-count', ['M03', 'M11']);
        $this->withSession(['workspace_branch' => $branch]);
        $session = $this->uploadSession($tenant, $branch);
        $count = function (): int {
            DB::enableQueryLog();
            DB::flushQueryLog();
            $this->get(route('photo.studio'))->assertOk();
            $queries = collect(DB::getQueryLog())->filter(fn (array $query): bool => str_contains($query['query'], '"files"') || str_contains($query['query'], '`files`'));
            DB::disableQueryLog();

            return $queries->count();
        };

        $this->receivedFile($tenant, $session, 'one.png', 'image/png');
        $first = $count();
        for ($i = 0; $i < 20; $i++) {
            $this->receivedFile($tenant, $session, 'more-'.$i.'.png', 'image/png');
        }
        $this->assertSame($first, $count());
        $this->get(route('photo.studio'))->assertInertia(fn (AssertableInertia $page) => $page->has('received', 12));
    }

    /** @return array{User, int, int} */
    private function shop(string $slug, array $modules): array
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
            'branch_limit' => 1, 'staff_limit' => 2, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDay(), 'ends_at' => now()->addDay(),
            'terms_snapshot' => json_encode(['modules' => $modules]), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return [$owner, $tenant, $branch];
    }

    private function uploadSession(int $tenant, int $branch): int
    {
        return DB::table('upload_sessions')->insertGetId([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'token_hash' => hash('sha256', Str::random(20)),
            'pin_hash' => 'test-fixture', 'state' => 'active', 'max_files' => 5, 'expires_at' => now()->addMinutes(30),
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function receivedFile(int $tenant, int $session, string $name, string $mime, string $scan = 'clean', ?Carbon $expires = null, bool $deleted = false): int
    {
        return DB::table('files')->insertGetId([
            'tenant_id' => $tenant, 'upload_session_id' => $session, 'storage_key' => $tenant.'/'.$session.'/'.Str::random(20),
            'original_name' => $name, 'mime' => $mime, 'size_bytes' => 1200, 'sha256' => hash('sha256', $name),
            'scan_status' => $scan, 'sensitivity' => 'private', 'expires_at' => $expires ?? now()->addHours(2),
            'deleted_at' => $deleted ? now() : null, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function employee(User $user, int $tenant, int $branch, string $role): void
    {
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'user_id' => $user->id, 'branch_id' => $branch, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);
    }
}
