<?php

namespace App;

use App\Http\Requests\SaveStaffRequest;
use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class StaffManagement
{
    public static function members(int $tenantId): Builder
    {
        return DB::table('memberships')->where('memberships.tenant_id', $tenantId);
    }

    public static function save(SaveStaffRequest $request, ?int $id): void
    {
        $data = $request->validated();
        $branchId = $data['scope'] === 'all' ? null : (int) $data['branch_id'];

        DB::transaction(function () use ($request, $id, $data, $branchId): void {
            $workspace = ShopManagementAccess::authorizeWrite($request, ownerOnly: true);
            $tenantId = $workspace->tenant_id;
            $members = self::members($tenantId);
            if ($id === null) {
                $staff = User::query()->where('email', $data['email'])->where('status', 'active')->whereNotNull('email_verified_at')->first();
                if ($staff === null || $staff->is($request->user())) {
                    throw ValidationException::withMessages(['email' => __('shop_management.staff_unavailable')]);
                }
                $membership = (clone $members)->where('user_id', $staff->getKey())->first();
            } else {
                $membership = (clone $members)->where('id', $id)->whereIn('status', ['active', 'invited', 'suspended'])->firstOrFail();
                $staff = User::query()->findOrFail($membership->user_id);
            }

            $roles = TenantRoles::assignments($tenantId, $staff->getMorphClass())->where('model_has_roles.model_id', $staff->getKey())
                ->pluck('roles.name')->all();
            abort_if(in_array(TenantRoles::OWNER, $roles, true), 403);
            self::checkBranch($tenantId, $branchId, 'branch_id');
            $same = $membership !== null && $membership->branch_id === $branchId && $roles === [$data['role']];
            if ($id === null && $membership !== null && $membership->status !== 'revoked') {
                if ($same && $membership->status === 'invited') {
                    return;
                }
                throw ValidationException::withMessages(['email' => __('shop_management.staff_exists')]);
            }
            if ($id !== null && $same) {
                return;
            }
            if ($id === null) {
                self::checkCapacity($workspace->term, $tenantId, 'email');
            }

            $details = ['branch_id' => $branchId, 'all_branches' => $branchId === null, 'updated_at' => now()];
            $status = $id === null ? 'invited' : $membership->status;
            if ($membership === null) {
                $membershipId = $members->insertGetId([
                    ...$details, 'status' => $status, 'tenant_id' => $tenantId, 'user_id' => $staff->getKey(), 'created_at' => now(),
                ]);
            } else {
                $membershipId = $membership->id;
                $members->where('id', $membershipId)->update([...$details, 'status' => $status]);
            }
            TenantRoles::assign($staff, $tenantId, $data['role']);
            self::audit($id === null ? 'invited' : 'updated', $membershipId, $tenantId, $request->user()->getKey(), [
                'status' => $status, 'role' => $data['role'], 'branch_id' => $branchId,
            ]);
        }, 3);
    }

    public static function transition(Request $request, int $id, string $action): void
    {
        ShopManagementAccess::authorize($request, ownerOnly: true);
        DB::transaction(function () use ($request, $id, $action): void {
            $workspace = ShopManagementAccess::authorizeWrite($request, ownerOnly: true);
            $tenantId = $workspace->tenant_id;
            $query = self::members($tenantId)->where('id', $id);
            $member = (clone $query)->firstOrFail();
            $staff = User::query()->findOrFail($member->user_id);
            $isOwner = TenantRoles::assignments($tenantId, $staff->getMorphClass())
                ->where('model_has_roles.model_id', $staff->getKey())->where('roles.name', TenantRoles::OWNER)->exists();
            abort_if($staff->is($request->user()) || $isOwner, 403);

            $target = match ($action) {
                'suspend' => 'suspended',
                'resume' => 'active',
                'revoke' => 'revoked',
            };
            if ($member->status === $target) {
                return;
            }
            $allowed = match ($action) {
                'suspend' => $member->status === 'active',
                'resume' => $member->status === 'suspended',
                'revoke' => in_array($member->status, ['active', 'invited', 'suspended'], true),
            };
            if (! $allowed) {
                throw ValidationException::withMessages(['staff' => __('shop_management.invalid_staff_state')]);
            }
            if ($action === 'resume') {
                self::checkCapacity($workspace->term, $tenantId, 'staff');
                self::checkBranch($tenantId, $member->branch_id, 'staff');
            }
            if ($action === 'revoke') {
                TenantRoles::assign($staff, $tenantId, null);
            }
            $query->update(['status' => $target, 'updated_at' => now()]);
            self::audit($action === 'resume' ? 'resumed' : $target, $id, $tenantId, $request->user()->getKey(), [
                'previous_status' => $member->status, 'status' => $target,
            ]);
        }, 3);
    }

    public static function respond(Request $request, int $id, bool $accept): void
    {
        $actorId = $request->user()->getKey();
        $tenantId = DB::table('memberships')->where('id', $id)->where('user_id', $actorId)->value('tenant_id');
        abort_if($tenantId === null, 404);

        DB::transaction(function () use ($actorId, $tenantId, $id, $accept): void {
            $actor = User::query()->lockForUpdate()->findOrFail($actorId);
            abort_unless($actor->status === 'active' && $actor->hasVerifiedEmail(), 403);
            $tenant = DB::table('tenants')->where('id', $tenantId)->lockForUpdate()->firstOrFail();
            $query = self::members($tenantId)->where('id', $id)->where('user_id', $actorId);
            $member = (clone $query)->firstOrFail();
            abort_unless($tenant->status === 'active', 404);
            $target = $accept ? 'active' : 'revoked';

            if ($member->status === $target) {
                return;
            }
            abort_unless($member->status === 'invited', 404);
            if ($accept) {
                $roles = TenantRoles::assignments($tenantId, $actor->getMorphClass())->where('model_has_roles.model_id', $actorId);
                abort_unless($roles->whereIn('roles.name', TenantRoles::STAFF)->exists(), 404);
                $term = SubscriptionAccess::effective($tenantId);
                if (! SubscriptionAccess::hasModule($term, 'M02')) {
                    throw ValidationException::withMessages(['invitation' => __('shop_management.invitation_unavailable')]);
                }
                self::checkBranch($tenantId, $member->branch_id, 'invitation');
                if (SubscriptionAccess::staffCount($tenantId) > SubscriptionAccess::limit($term, 'staff_limit')) {
                    throw ValidationException::withMessages(['invitation' => __('shop_management.staff_limit')]);
                }
            } else {
                TenantRoles::assign($actor, $tenantId, null);
            }
            $query->update(['status' => $target, 'updated_at' => now()]);
            self::audit($accept ? 'accepted' : 'declined', $id, $tenantId, $actorId, ['status' => $target]);
        }, 3);
    }

    private static function checkBranch(int $tenantId, ?int $branchId, string $field): void
    {
        if ($branchId !== null && ! DB::table('branches')->where('tenant_id', $tenantId)->where('id', $branchId)
            ->where('status', 'active')->whereNull('archived_at')->exists()) {
            throw ValidationException::withMessages([$field => __('shop_management.invalid_branch')]);
        }
    }

    private static function checkCapacity(object $term, int $tenantId, string $field): void
    {
        if (SubscriptionAccess::staffCount($tenantId) >= SubscriptionAccess::limit($term, 'staff_limit')) {
            throw ValidationException::withMessages([$field => __('shop_management.staff_limit')]);
        }
    }

    /** @param array<string, string|int|null> $changes */
    private static function audit(string $action, int $id, int $tenantId, int $actorId, array $changes): void
    {
        AuditLog::append('membership.'.$action, 'membership', $id, $tenantId, $actorId, $changes);
    }
}
