<?php

namespace App;

use App\Http\Requests\SaveCatalogEntryRequest;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CatalogEntries
{
    public static function save(SaveCatalogEntryRequest $request, CatalogEntity $entity, ?int $id): void
    {
        $data = $request->entry();

        DB::transaction(function () use ($request, $entity, $id, $data): void {
            $workspace = CatalogAccess::authorizeWrite($request);
            $query = $entity->query($workspace->tenant_id);
            $previous = $id === null ? null : (clone $query)->where('id', $id)->whereNull('archived_at')->firstOrFail();
            // The shop's row is locked above, so two saves cannot be given the same code.
            $data['code'] ??= $previous->code ?? self::nextCode($query, $entity);
            if ((clone $query)->where('code', $data['code'])->when($id !== null, fn ($query) => $query->where('id', '!=', $id))->exists()) {
                throw ValidationException::withMessages(['code' => __('catalog.duplicate_code')]);
            }

            if ($entity === CatalogEntity::Service) {
                self::checkCategory($workspace->tenant_id, $data['category_id'], $data['active']);
            } elseif ($previous?->active && ! $data['active'] && self::hasServices($workspace->tenant_id, $id, activeOnly: true)) {
                throw ValidationException::withMessages(['active' => __('catalog.active_services')]);
            }

            $changed = $previous === null ? $data : array_diff_assoc($data, [
                ...(array) $previous,
                'active' => (bool) $previous->active,
                'is_public' => (bool) ($previous->is_public ?? false),
            ]);
            if ($changed === []) {
                return;
            }

            $now = now();
            if ($id === null) {
                $id = $query->insertGetId([...$data, 'tenant_id' => $workspace->tenant_id, 'created_at' => $now, 'updated_at' => $now]);
            } else {
                $query->where('id', $id)->update([...$changed, 'updated_at' => $now]);
            }

            $changes = ['code' => $data['code'], 'fields' => array_keys($changed)];
            if (isset($changed['base_price'])) {
                $changes['base_price'] = $data['base_price'];
                $changes['previous_base_price'] = $previous?->base_price;
            }
            $action = $previous === null ? 'created' : 'updated';
            AuditLog::append($entity->subject().'.'.$action, $entity->subject(), $id, $workspace->tenant_id, $request->user()->getKey(), $changes);
        }, 3);
    }

    public static function archive(Request $request, CatalogEntity $entity, int $id, bool $archive): void
    {
        DB::transaction(function () use ($request, $entity, $id, $archive): void {
            $workspace = CatalogAccess::authorizeWrite($request);
            $query = $entity->query($workspace->tenant_id)->where('id', $id);
            $entry = (clone $query)->firstOrFail();

            if (($entry->archived_at !== null) === $archive) {
                return;
            }

            if ($archive && $entity === CatalogEntity::Category && self::hasServices($workspace->tenant_id, $id, activeOnly: false)) {
                throw ValidationException::withMessages(['entry' => __('catalog.category_in_use')]);
            }
            if (! $archive && $entity === CatalogEntity::Service) {
                self::checkCategory($workspace->tenant_id, $entry->category_id, requireActive: false, errorField: 'entry');
            }

            $now = now();
            $query->update(['archived_at' => $archive ? $now : null, 'active' => false, 'updated_at' => $now]);
            $action = $archive ? 'archived' : 'restored';
            AuditLog::append($entity->subject().'.'.$action, $entity->subject(), $id, $workspace->tenant_id, $request->user()->getKey(), [
                'code' => $entry->code, 'active' => false,
            ]);
        }, 3);
    }

    /** A short code not yet used in this shop: c1, c2 … for categories and s1, s2 … for services. */
    private static function nextCode(Builder $query, CatalogEntity $entity): string
    {
        $prefix = $entity === CatalogEntity::Category ? 'c' : 's';
        $number = (clone $query)->count();
        do {
            $code = $prefix.++$number;
        } while ((clone $query)->where('code', $code)->exists());

        return $code;
    }

    private static function hasServices(int $tenantId, int $categoryId, bool $activeOnly): bool
    {
        return CatalogEntity::Service->query($tenantId)->where('category_id', $categoryId)->whereNull('archived_at')
            ->when($activeOnly, fn ($query) => $query->where('active', true))->exists();
    }

    private static function checkCategory(int $tenantId, int $categoryId, bool $requireActive, string $errorField = 'category_id'): void
    {
        $valid = CatalogEntity::Category->query($tenantId)->where('id', $categoryId)->whereNull('archived_at')
            ->when($requireActive, fn ($query) => $query->where('active', true))->exists();
        if (! $valid) {
            throw ValidationException::withMessages([$errorField => __('catalog.category_unavailable')]);
        }
    }
}
