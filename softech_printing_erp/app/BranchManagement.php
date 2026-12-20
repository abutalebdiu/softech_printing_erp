<?php

namespace App;

use App\Http\Requests\SaveBranchRequest;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class BranchManagement
{
    public static function save(SaveBranchRequest $request, ?int $id): void
    {
        $input = $request->validated();

        DB::transaction(function () use ($request, $id, $input): void {
            $workspace = ShopManagementAccess::authorizeWrite($request, ownerOnly: $id === null);
            abort_unless(ShopManagementAccess::canEditBranch($request->user(), $workspace), 403);
            $branches = ShopManagementAccess::branches($request->user(), $workspace);
            $now = now();

            if ($id === null) {
                self::checkCapacity($workspace);
                if ((clone $branches)->where('code', $input['code'])->exists()) {
                    throw ValidationException::withMessages(['code' => __('shop_management.duplicate_branch')]);
                }
                $id = $branches->insertGetId([
                    ...$input, 'tenant_id' => $workspace->tenant_id, 'created_at' => $now, 'updated_at' => $now,
                ]);
                $action = 'created';
                $changed = $input;
            } else {
                $row = $branches->where('id', $id)->whereNull('archived_at')->firstOrFail();
                $changed = array_diff_assoc($input, (array) $row);
                if ($changed === []) {
                    return;
                }
                DB::table('branches')->where('tenant_id', $workspace->tenant_id)->where('id', $row->id)->whereNull('archived_at')
                    ->update([...$changed, 'updated_at' => $now]);
                $action = 'updated';
            }

            AuditLog::append('branch.'.$action, 'branch', $id, $workspace->tenant_id, $request->user()->getKey(), [
                'fields' => array_keys($changed),
            ]);
        }, 3);
    }

    public static function archive(Request $request, int $id, bool $archive): void
    {
        ShopManagementAccess::authorize($request, ownerOnly: true);
        DB::transaction(function () use ($request, $id, $archive): void {
            $workspace = ShopManagementAccess::authorizeWrite($request, ownerOnly: true);
            $query = ShopManagementAccess::branches($request->user(), $workspace)->where('id', $id);
            $branch = (clone $query)->firstOrFail();
            if (($branch->archived_at !== null) === $archive) {
                return;
            }

            if ($archive) {
                $hasOtherBranch = ShopManagementAccess::branches($request->user(), $workspace)->where('id', '!=', $id)
                    ->where('status', 'active')->whereNull('archived_at')->exists();
                if ($branch->code === 'MAIN' || ! $hasOtherBranch) {
                    throw ValidationException::withMessages(['branch' => __('shop_management.required_branch')]);
                }
                $hasStaff = DB::table('memberships')->where('tenant_id', $workspace->tenant_id)->where('branch_id', $id)
                    ->whereIn('status', ['active', 'invited'])->exists();
                if ($hasStaff) {
                    throw ValidationException::withMessages(['branch' => __('shop_management.branch_in_use')]);
                }
            } else {
                self::checkCapacity($workspace, 'branch');
            }

            $now = now();
            $status = $archive ? 'inactive' : 'active';
            $query->update(['archived_at' => $archive ? $now : null, 'status' => $status, 'updated_at' => $now]);
            $event = $archive ? 'branch.archived' : 'branch.restored';
            AuditLog::append($event, 'branch', $id, $workspace->tenant_id, $request->user()->getKey(), ['status' => $status]);
        }, 3);
    }

    private static function checkCapacity(object $workspace, string $field = 'code'): void
    {
        $limit = SubscriptionAccess::limit($workspace->term, 'branch_limit');
        if (SubscriptionAccess::branchCount($workspace->tenant_id) >= $limit) {
            throw ValidationException::withMessages([$field => __('shop_management.branch_limit')]);
        }
    }
}
