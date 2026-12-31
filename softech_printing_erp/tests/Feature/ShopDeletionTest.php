<?php

namespace Tests\Feature;

use App\Cashbook;
use App\Models\User;
use App\ShopDeletion;
use App\TenantRoles;
use Illuminate\Foundation\Testing\LazilyRefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

/** Deleting a shop takes everything it made with it, and nothing of anyone else's. */
class ShopDeletionTest extends TestCase
{
    use LazilyRefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->travelTo(Carbon::parse('2026-12-27 06:00:00', 'UTC'));
        foreach (['transfer', 'shop-assets', 'local'] as $disk) {
            Storage::fake($disk);
        }
    }

    public function test_every_table_holding_shop_rows_is_deleted_in_an_order_the_database_allows(): void
    {
        $tables = Schema::getTableListing(Schema::getCurrentSchemaName(), schemaQualified: false);
        $holding = array_values(array_filter($tables, fn (string $table): bool => Schema::hasColumn($table, 'tenant_id')));

        $this->assertEqualsCanonicalizing($holding, ShopDeletion::TABLES);

        $position = array_flip(ShopDeletion::TABLES);
        foreach (ShopDeletion::TABLES as $table) {
            foreach (Schema::getForeignKeys($table) as $key) {
                $parent = $key['foreign_table'];
                if ($parent !== $table && isset($position[$parent])) {
                    $this->assertLessThan($position[$parent], $position[$table], "{$table} points at {$parent}, so it has to go first.");
                }
            }
        }
    }

    public function test_deleting_a_shop_removes_its_records_files_and_accounts_and_nobody_elses(): void
    {
        [$owner, $tenant, $branch] = $this->busyShop('going');
        $staff = $this->member($tenant, $branch, 'cashier');
        // Someone who also works next door keeps the account.
        [$neighbour, $other, $otherBranch] = $this->busyShop('staying');
        $shared = $this->member($tenant, $branch, 'cashier');
        $this->join($shared, $other, $otherBranch, 'cashier');
        $kept = $this->counts($other);
        $super = $this->signInSuper();

        $this->get(route('admin.shops.show', 'going'))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('shop.deletion.url', route('admin.shops.destroy', 'going'))->where('shop.deletion.invoices', 2)
            ->where('shop.deletion.accounts', [$owner->email, $staff->email])->where('shop.deletion.kept', [$shared->email]));

        $this->delete(route('admin.shops.destroy', 'going'), ['confirm' => 'going'])
            ->assertSessionHasNoErrors()->assertSessionHas('status', __('shop_lifecycle.deleted'))
            ->assertRedirect(route('admin.shops.index', ['status' => 'active']));

        $this->assertDatabaseMissing('tenants', ['id' => $tenant]);
        foreach (ShopDeletion::TABLES as $table) {
            $this->assertSame(0, DB::table($table)->where('tenant_id', $tenant)->count(), $table);
        }
        $this->assertDatabaseMissing('users', ['id' => $owner->id]);
        $this->assertDatabaseMissing('users', ['id' => $staff->id]);
        $this->assertDatabaseHas('users', ['id' => $shared->id]);
        $this->assertDatabaseHas('users', ['id' => $neighbour->id]);
        Storage::disk('shop-assets')->assertDirectoryEmpty((string) $tenant);
        Storage::disk('transfer')->assertDirectoryEmpty((string) $tenant);
        Storage::disk('local')->assertDirectoryEmpty('voter-lists/'.$tenant);

        $this->assertSame($kept, $this->counts($other));
        Storage::disk('transfer')->assertExists($other.'/1/file.pdf');
        $this->assertDatabaseHas('audit_logs', ['event_code' => 'tenant.deleted', 'tenant_id' => null, 'user_id' => $super->id]);
    }

    public function test_only_the_platform_owner_deletes_a_shop_and_only_after_typing_its_name(): void
    {
        [$owner, $tenant] = $this->busyShop('guarded');
        $url = route('admin.shops.destroy', 'guarded');

        $this->actingAs($owner)->delete($url, ['confirm' => 'guarded'])->assertForbidden();
        $this->signInPlatform(['platform_shop_reviewer' => true]);
        $this->get(route('admin.shops.show', 'guarded'))->assertInertia(fn (AssertableInertia $page) => $page->where('shop.deletion', null));
        $this->delete($url, ['confirm' => 'guarded'])->assertForbidden();

        $this->signInSuper();
        $this->delete($url)->assertSessionHasErrors('confirm');
        $this->delete($url, ['confirm' => 'Guarded shop'])->assertSessionHasErrors('confirm');

        $this->assertDatabaseHas('tenants', ['id' => $tenant]);
        $this->assertDatabaseHas('users', ['id' => $owner->id]);
    }

    public function test_an_account_without_a_shop_can_be_deleted_and_one_with_a_shop_cannot(): void
    {
        [$owner] = $this->busyShop('has-shop');
        $lone = User::factory()->create();
        $super = $this->signInSuper();
        $delete = fn (User $user) => $this->post(route('admin.customers.action', [$user->id, 'delete']));

        $this->get(route('admin.customers.index', ['q' => $lone->email]))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('customers.data.0.actions', fn ($actions) => collect($actions)->contains('name', 'delete')));
        $this->get(route('admin.customers.index', ['q' => $owner->email]))->assertInertia(fn (AssertableInertia $page) => $page
            ->where('customers.data.0.actions', fn ($actions) => ! collect($actions)->contains('name', 'delete')));

        $delete($owner)->assertSessionHasErrors('account');
        $delete($super)->assertSessionHasErrors('account');
        $delete($lone)->assertSessionHasNoErrors();

        $this->assertDatabaseHas('users', ['id' => $owner->id]);
        $this->assertDatabaseHas('users', ['id' => $super->id]);
        $this->assertDatabaseMissing('users', ['id' => $lone->id]);
        $this->assertDatabaseHas('audit_logs', ['event_code' => 'user.deleted', 'user_id' => $super->id]);
    }

    /**
     * A shop with the kinds of rows that hold on to one another: bills, a payment given back, a voided bill, expenses,
     * a cash drawer, a support question and files.
     *
     * @return array{User, int, int}
     */
    private function busyShop(string $slug): array
    {
        auth()->guard('web')->logout();
        $owner = User::factory()->create();
        $this->flushSession()->actingAs($owner)->post(route('shops.register'), [
            'slug' => $slug, 'name_bn' => 'পরীক্ষার দোকান', 'business_type' => 'studio', 'branch_name_bn' => 'প্রধান শাখা',
        ])->assertSessionHasNoErrors();
        $tenant = (int) DB::table('tenants')->where('slug', $slug)->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['status' => 'active', 'verified_at' => now()]);
        $branch = (int) DB::table('branches')->where('tenant_id', $tenant)->value('id');
        $plan = DB::table('plans')->insertGetId([
            'code' => $slug, 'name_bn' => 'প্ল্যান', 'name_en' => 'Plan', 'price' => '50.00', 'term_days' => 30,
            'branch_limit' => 2, 'staff_limit' => 5, 'storage_bytes' => 0, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('subscriptions')->insert([
            'tenant_id' => $tenant, 'plan_id' => $plan, 'state' => 'active', 'starts_at' => now()->subDays(5), 'ends_at' => now()->addDays(3),
            'terms_snapshot' => json_encode(['modules' => ['M12', 'M13']]), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->withSession(['workspace_branch' => $branch]);

        $this->post(route('cash-shifts.open'), [
            'branch_id' => $branch, 'date' => Cashbook::today(), 'amount' => '100.00', 'idempotency_key' => Str::uuid()->toString(),
        ])->assertSessionHasNoErrors();
        $paid = $this->bill($tenant, $branch);
        $this->post(route('invoices.receive', $paid), [
            'amount' => '20.00', 'method' => 'cash', 'reference' => null, 'idempotency_key' => Str::uuid()->toString(),
        ])->assertSessionHasNoErrors();
        $this->post(route('invoices.refund.post', [$paid, DB::table('payments')->where('tenant_id', $tenant)->value('id')]), [
            'amount' => '20.00', 'idempotency_key' => Str::uuid()->toString(),
        ])->assertSessionHasNoErrors();
        $this->post(route('invoices.void.post', $paid), ['reason' => 'Wrong price'])->assertSessionHasNoErrors();
        $this->bill($tenant, $branch);
        $this->post(route('expenses.post'), [
            'branch_id' => $branch, 'idempotency_key' => Str::uuid()->toString(), 'category' => '5100',
            'description' => 'Synthetic supplies', 'expense_date' => Cashbook::today(), 'amount' => '10.20', 'method' => 'cash',
        ])->assertSessionHasNoErrors();

        $session = DB::table('upload_sessions')->insertGetId([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'token_hash' => hash('sha256', $slug), 'pin_hash' => 'x',
            'expires_at' => now()->addDay(), 'max_files' => 5, 'state' => 'open', 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('files')->insert([
            'tenant_id' => $tenant, 'upload_session_id' => $session, 'storage_key' => $tenant.'/1/file.pdf', 'original_name' => 'file.pdf',
            'mime' => 'application/pdf', 'size_bytes' => 3, 'sha256' => hash('sha256', 'pdf'), 'scan_status' => 'clean',
            'sensitivity' => 'private', 'created_at' => now(), 'updated_at' => now(),
        ]);
        Storage::disk('transfer')->put($tenant.'/1/file.pdf', 'pdf');
        Storage::disk('local')->putFileAs('voter-lists/'.$tenant, UploadedFile::fake()->create('list.bin', 1), 'list.bin');
        Storage::disk('shop-assets')->put($tenant.'/logo-x.png', 'png');

        return [$owner, $tenant, $branch];
    }

    private function bill(int $tenant, int $branch): int
    {
        $service = DB::table('services')->where('tenant_id', $tenant)->where('code', 'COPY')->value('id');
        if ($service === null) {
            $category = DB::table('service_categories')->insertGetId([
                'tenant_id' => $tenant, 'code' => 'PRINT', 'name_bn' => 'প্রিন্ট', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
            ]);
            $service = DB::table('services')->insertGetId([
                'tenant_id' => $tenant, 'category_id' => $category, 'code' => 'COPY', 'name_bn' => 'প্রিন্ট কপি', 'name_en' => 'Printing',
                'unit' => 'hour', 'base_price' => '45.67', 'active' => true, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        $this->post(route('jobs.store'), [
            'branch_id' => $branch, 'submission' => Str::uuid()->toString(), 'priority' => 'normal',
            'items' => [['service_id' => $service, 'quantity' => '1.25', 'quoted_price' => '45.67']],
        ])->assertSessionHasNoErrors();
        $job = DB::table('service_jobs')->where('tenant_id', $tenant)->max('id');
        $this->post(route('invoices.post', $job))->assertSessionHasNoErrors();

        return (int) DB::table('invoices')->where('service_job_id', $job)->where('state', 'posted')->value('id');
    }

    private function member(int $tenant, int $branch, string $role): User
    {
        $user = User::factory()->create();
        $this->join($user, $tenant, $branch, $role);

        return $user;
    }

    private function join(User $user, int $tenant, int $branch, string $role): void
    {
        DB::table('memberships')->insert([
            'tenant_id' => $tenant, 'branch_id' => $branch, 'user_id' => $user->id, 'all_branches' => false,
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        TenantRoles::assign($user, $tenant, $role);
    }

    /** @return array<string, int> */
    private function counts(int $tenant): array
    {
        return collect(ShopDeletion::TABLES)->mapWithKeys(fn (string $table): array => [
            $table => DB::table($table)->where('tenant_id', $tenant)->count(),
        ])->all();
    }

    private function signInSuper(): User
    {
        return $this->signInPlatform(['platform_super_admin' => true]);
    }

    /** @param array<string, bool> $capabilities */
    private function signInPlatform(array $capabilities): User
    {
        auth()->guard('web')->logout();
        $member = User::factory()->create([...$capabilities, 'two_factor_secret' => (new Google2FA)->generateSecretKey()]);
        $otp = (new Google2FA)->getCurrentOtp($member->two_factor_secret);
        $this->flushSession()->actingAs($member)->post(route('admin.two-factor.confirm'), ['authenticator_code' => $otp])
            ->assertSessionHasNoErrors()->assertRedirect();
        $this->actingAs($member->fresh());

        return $member;
    }
}
