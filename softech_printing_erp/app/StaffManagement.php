<?php

namespace App;

use App\Http\Requests\SaveStaffRequest;
use App\Models\User;
use App\Notifications\StaffInvitation;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class StaffManagement
{
    public static function members(int $tenantId): Builder
    {
        return DB::table('memberships')->where('memberships.tenant_id', $tenantId);
    }

    /**
     * Invites a person, or changes what a member may do. A person with no account gets one here: they choose its
     * password from a link sent to their address, which also verifies the address.
     *
     * @return string the language key that tells the owner what happened
     */
    public static function save(SaveStaffRequest $request, ?int $id): string
    {
        $data = $request->validated();
        $branchId = $data['scope'] === 'all' ? null : (int) $data['branch_id'];
        $invited = null;
        $shopId = 0;

        DB::transaction(function () use ($request, $id, $data, $branchId, &$invited, &$shopId): void {
            $workspace = ShopManagementAccess::authorizeWrite($request, ownerOnly: true);
            $tenantId = $shopId = (int) $workspace->tenant_id;
            $members = self::members($tenantId);
            if ($id === null) {
                $staff = User::query()->whereRaw('LOWER(email) = ?', [$data['email']])->first();
                if ($staff === null) {
                    $staff = self::newAccount($data['name'] ?? null, $data['email']);
                } elseif ($staff->is($request->user()) || ! self::canBeInvited($staff, $tenantId)) {
                    throw ValidationException::withMessages(['email' => __('shop_management.staff_unavailable')]);
                }
                // Until the address is verified the person still has a password to choose.
                $invited = $staff->hasVerifiedEmail() ? null : $staff;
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

        if ($invited === null) {
            return $id === null ? 'shop_management.invited' : 'shop_management.saved';
        }
        // After the invitation is saved: a mail server that is down must not undo it.
        $sent = rescue(function () use ($invited, $shopId): bool {
            self::mailInvitation($invited, $shopId);

            return true;
        }, false);

        return $sent ? 'shop_management.invited_by_mail' : 'shop_management.invite_mail_failed';
    }

    /** Mails a fresh link with which the person chooses a password. Throws when the mail server refuses. */
    public static function mailInvitation(User $staff, int $tenantId): void
    {
        $shop = DB::table('tenants')->where('id', $tenantId)->firstOrFail(['name_bn', 'name_en']);
        MessageLog::mail('staff_invitation', $staff->email, (int) $staff->getKey(), $tenantId,
            fn () => $staff->notify(new StaffInvitation($shop->name_bn, $shop->name_en, Password::createToken($staff))));
    }

    /** An account the staff member finishes: nobody knows this password, so only the emailed link opens the account. */
    private static function newAccount(?string $name, string $email): User
    {
        if ($name === null) {
            throw ValidationException::withMessages(['name' => __('shop_management.staff_name_needed')]);
        }
        $staff = new User(['name' => $name, 'email' => $email, 'password' => Str::password(32)]);
        $staff->locale = app()->getLocale();
        $staff->save();

        return $staff;
    }

    /** A verified, active account; or one still waiting for its password that this shop has invited before. */
    private static function canBeInvited(User $staff, int $tenantId): bool
    {
        if ($staff->hasVerifiedEmail()) {
            return $staff->status === 'active';
        }

        return $staff->status === 'pending' && self::members($tenantId)->where('user_id', $staff->getKey())->exists();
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
