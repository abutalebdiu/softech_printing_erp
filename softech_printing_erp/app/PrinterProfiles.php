<?php

namespace App;

use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class PrinterProfiles
{
    public const PAPER_SIZES = [
        'document' => ['A4', 'A3', 'A5'],
        'photo' => ['4R', 'A4', 'A3', 'A5'],
        'thermal' => ['58mm', '80mm'],
    ];

    public const MAX_COPIES = 99;

    public static function canManage(User $actor, int $tenant): bool
    {
        return WorkspaceAccess::ownedShops($actor)->where('tenants.id', $tenant)->exists()
            || TenantRoles::allows($actor, $tenant, TenantRoles::EDIT_BRANCHES);
    }

    public static function query(object $workspace): Builder
    {
        return DB::table('equipment')->where('tenant_id', $workspace->tenant_id)->where('branch_id', $workspace->branch_id)
            ->where('type', 'printer');
    }

    /** @return array{kind: string, paper_sizes: list<string>, default_paper: string, copies: int, color_mode: string} */
    public static function settings(object $profile): array
    {
        return json_decode($profile->configuration, true, flags: JSON_THROW_ON_ERROR);
    }

    /** @param array{branch_id: int, code: string, name: string, kind: string, paper_sizes: list<string>, default_paper: string, copies: int, color_mode: string, version?: int} $input */
    public static function save(object $workspace, User $actor, ?int $id, array $input): void
    {
        if ((int) $input['branch_id'] !== (int) $workspace->branch_id) {
            throw ValidationException::withMessages(['branch_id' => __('printers.branch_changed')]);
        }

        DB::transaction(function () use ($workspace, $actor, $id, $input): void {
            self::lockWorkspace($workspace, $actor);
            $profiles = self::query($workspace);
            $profile = $id === null ? null : (clone $profiles)->where('id', $id)->where('status', 'active')->lockForUpdate()->firstOrFail();
            if ($profile !== null) {
                self::checkVersion($profile, $input['version']);
            }
            if (DB::table('equipment')->where('tenant_id', $workspace->tenant_id)->where('code', $input['code'])
                ->when($id !== null, fn (Builder $query) => $query->where('id', '!=', $id))->exists()) {
                throw ValidationException::withMessages(['code' => __('printers.duplicate_code')]);
            }

            $settings = [
                'kind' => $input['kind'],
                'paper_sizes' => array_values(array_intersect(self::PAPER_SIZES[$input['kind']], $input['paper_sizes'])),
                'default_paper' => $input['default_paper'], 'copies' => (int) $input['copies'], 'color_mode' => $input['color_mode'],
            ];
            if ($profile !== null && $profile->code === $input['code'] && $profile->name === $input['name']
                && self::settings($profile) == $settings) {
                return;
            }

            $now = now();
            $fields = ['code' => $input['code'], 'name' => $input['name'], 'configuration' => json_encode($settings, JSON_THROW_ON_ERROR), 'updated_at' => $now];
            if ($profile === null) {
                $id = $profiles->insertGetId([
                    ...$fields, 'tenant_id' => $workspace->tenant_id, 'branch_id' => $workspace->branch_id,
                    'type' => 'printer', 'status' => 'active', 'created_at' => $now,
                ]);
            } else {
                $profiles->where('id', $id)->update([...$fields, 'version' => $profile->version + 1]);
            }
            self::audit($workspace, $actor, $id, $profile === null ? 'created' : 'updated');
        }, 3);
    }

    public static function archive(object $workspace, User $actor, int $id, int $version, bool $archive): void
    {
        DB::transaction(function () use ($workspace, $actor, $id, $version, $archive): void {
            self::lockWorkspace($workspace, $actor);
            $query = self::query($workspace)->where('id', $id);
            $profile = (clone $query)->lockForUpdate()->firstOrFail();
            $state = $archive ? 'archived' : 'active';
            if ($profile->status === $state) {
                return;
            }

            self::checkVersion($profile, $version);
            $now = now();
            $query->update([
                'status' => $state, 'archived_at' => $archive ? $now : null, 'version' => $profile->version + 1, 'updated_at' => $now,
            ]);
            self::audit($workspace, $actor, $id, $archive ? 'archived' : 'restored');
        }, 3);
    }

    private static function checkVersion(object $profile, int $version): void
    {
        if ((int) $profile->version !== $version) {
            throw ValidationException::withMessages(['profile' => __('printers.profile_changed')]);
        }
    }

    private static function lockWorkspace(object $workspace, User $actor): void
    {
        $user = User::query()->lockForUpdate()->findOrFail($actor->getKey());
        abort_unless($user->status === 'active' && $user->hasVerifiedEmail(), 403);
        DB::table('tenants')->where('id', $workspace->tenant_id)->where('status', 'active')->lockForUpdate()->firstOrFail();
        abort_unless(WorkspaceAccess::branches($user)->where('branches.id', $workspace->branch_id)->exists(), 404);
        abort_unless(
            self::canManage($user, $workspace->tenant_id) && SubscriptionAccess::hasModule(SubscriptionAccess::effective($workspace->tenant_id), 'M14'),
            403,
        );
    }

    private static function audit(object $workspace, User $actor, int $id, string $action): void
    {
        AuditLog::append('printer_profile.'.$action, 'equipment', $id, $workspace->tenant_id, $actor->getKey(), ['branch_id' => $workspace->branch_id]);
    }
}
