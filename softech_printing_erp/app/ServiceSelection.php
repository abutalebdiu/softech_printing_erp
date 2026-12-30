<?php

namespace App;

use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class ServiceSelection
{
    public static function services(object $workspace, string $term): array
    {
        // What the shop takes most comes first, so that the ready-to-press choices are the useful ones; a shop with no
        // history yet sees them in the order of its categories.
        $used = fn (string $table): Builder => DB::table($table)->selectRaw('COUNT(*)')
            ->whereColumn($table.'.tenant_id', 'services.tenant_id')->whereColumn($table.'.service_id', 'services.id');
        $query = ServiceJobs::catalog($workspace)->select([
            'services.id', 'services.name_bn', 'services.name_en', 'services.code', 'services.unit', 'services.base_price', 'service_categories.code as category',
        ])->selectSub($used('invoice_items'), 'sold')->selectSub($used('job_items'), 'taken')
            ->orderByDesc('sold')->orderByDesc('taken')->orderBy('service_categories.sort_order')->orderBy('services.name_bn')->orderBy('services.id');
        if ($term !== '') {
            $pattern = strtr($term, ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
            $query->where(fn (Builder $names) => $names->whereRaw("services.name_bn LIKE ? ESCAPE '!'", [$pattern])
                ->orWhereRaw("services.name_en LIKE ? ESCAPE '!'", [$pattern])
                ->orWhereRaw("services.code LIKE ? ESCAPE '!'", [$pattern]));
        }
        $rows = $query->limit(26)->get();

        return [
            'entries' => $rows->take(25)->map(fn (object $row): array => [
                'id' => (int) $row->id, 'name_bn' => $row->name_bn, 'name_en' => $row->name_en, 'code' => $row->code,
                'unit' => $row->unit, 'price' => Money::decimal((string) $row->base_price), 'category' => $row->category,
            ])->values(),
            'hasMore' => $rows->count() > 25,
        ];
    }

    /** Where an owner starts while the shop has no service to sell; null once there is one, and for other people. */
    public static function firstServiceUrl(Request $request, object $workspace): ?string
    {
        if (ShopMenu::access($request, $request->user())['urls']['catalog'] === null || ServiceJobs::catalog($workspace)->exists()) {
            return null;
        }
        $hasCategory = CatalogEntity::Category->query((int) $workspace->tenant_id)->where('active', true)->whereNull('archived_at')->exists();

        // The first category's form is told it is the first step, so that the service form follows it.
        return $hasCategory ? CatalogEntity::Service->url('create', $workspace->slug) : CatalogEntity::Category->url('create', $workspace->slug).'?first=1';
    }

    public static function customers(object $workspace, string $term, bool $maskPhones = false): array
    {
        $query = CustomerProfiles::query($workspace)->whereNull('archived_at')->orderBy('name')->orderBy('id');
        $rows = CustomerProfiles::matching($query, $term, $maskPhones)->limit(26)->get(['id', 'name', 'phone']);

        return ['entries' => $rows->take(25)->map(fn (object $customer): array => self::customer($customer, $maskPhones))->values(),
            'hasMore' => $rows->count() > 25];
    }

    /** @return array{id: int, name: string, phone: ?string} */
    public static function customer(object $customer, bool $maskPhone = false): array
    {
        $phone = $customer->phone;
        if ($maskPhone && $phone !== null) {
            $phone = '•••• '.substr($phone, -4);
        }

        return ['id' => (int) $customer->id, 'name' => $customer->name, 'phone' => $phone];
    }
}
