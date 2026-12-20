<?php

namespace App;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

enum CatalogEntity: string
{
    case Category = 'categories';
    case Service = 'services';

    public function query(int $tenantId): Builder
    {
        return DB::table(match ($this) {
            self::Category => ServiceCategoryFields::TABLE,
            self::Service => ServiceFields::TABLE,
        })->where('tenant_id', $tenantId);
    }

    public function subject(): string
    {
        return $this === self::Category ? 'service_category' : 'service';
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return match ($this) {
            self::Category => ServiceCategoryFields::RULES,
            self::Service => ServiceFields::RULES,
        };
    }

    public function url(string $action, string $shop, ?int $entry = null): string
    {
        $parameters = ['shop' => $shop];
        if ($entry !== null) {
            $parameters['entry'] = $entry;
        }

        return route('catalog.'.$this->value.'.'.$action, $parameters);
    }
}
