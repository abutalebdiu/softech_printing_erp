<?php

namespace App;

use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class JobAssignments
{
    public static function eligible(object $workspace, string $modelType): Builder
    {
        return StaffManagement::members($workspace->tenant_id)->join('users', 'users.id', '=', 'memberships.user_id')
            ->where('memberships.status', 'active')->where('users.status', 'active')->whereNotNull('users.email_verified_at')
            ->where(fn (Builder $scope) => $scope->where('memberships.all_branches', true)->orWhere('memberships.branch_id', $workspace->branch_id))
            ->whereExists(TenantRoles::assignments($workspace->tenant_id, $modelType)->selectRaw('1')
                ->whereColumn('model_has_roles.model_id', 'memberships.user_id')->whereIn('roles.name', TenantRoles::DOCUMENT_ROLES));
    }

    public static function change(object $workspace, User $actor, int $jobId, ?int $memberId, int $version): void
    {
        abort_unless(ServiceJobs::canManage($actor, $workspace->tenant_id), 403);

        DB::transaction(function () use ($workspace, $actor, $jobId, $memberId, $version): void {
            $query = ServiceJobs::query($workspace)->where('service_jobs.id', $jobId);
            $job = (clone $query)->lockForUpdate()->firstOrFail();
            $previous = $job->assigned_membership_id === null ? null : (int) $job->assigned_membership_id;
            if ($previous === $memberId) {
                return;
            }
            if ((int) $job->version !== $version || ServiceJobs::FLOW[$job->status] === []) {
                throw ValidationException::withMessages(['assignment' => __('jobs.assignment_changed')]);
            }
            if ($memberId !== null && self::eligible($workspace, $actor->getMorphClass())
                ->where('memberships.id', $memberId)->lockForUpdate()->first(['memberships.id']) === null) {
                throw ValidationException::withMessages(['assignment' => __('jobs.worker_unavailable')]);
            }
            $query->update(['assigned_membership_id' => $memberId, 'version' => $version + 1, 'updated_at' => now()]);
            AuditLog::append('job.assignment_changed', 'service_job', $jobId, $workspace->tenant_id, $actor->getKey(), [
                'branch_id' => $workspace->branch_id, 'from_membership' => $previous, 'to_membership' => $memberId,
            ]);
        }, 3);
    }
}
