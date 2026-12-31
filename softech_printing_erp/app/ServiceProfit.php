<?php

namespace App;

use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Facades\DB;

/**
 * What each service earned in a period and what it cost to make. Sales are counted as the sales report counts them: the
 * lines of the bills issued in the period, less those of the bills voided in it. The cost of a line is the cost of its
 * service on the day it was billed; a line billed before a cost was given takes the service's cost of today. A service
 * with a line whose cost is not known shows no profit, so that nothing is guessed. Rent, pay and power are not in it.
 */
final class ServiceProfit
{
    /**
     * @return array{
     *     rows: list<array{name_bn: string, name_en: ?string, quantity: string, sales: string, cost: ?string, profit: ?string}>,
     *     totals: array{sales: string, cost: string, profit: string, unknown: string}
     * }
     */
    public static function forPeriod(object $workspace, string $from, string $to): array
    {
        $start = CarbonImmutable::parse($from, Cashbook::TIMEZONE)->utc()->toDateTimeString();
        $end = CarbonImmutable::parse($to, Cashbook::TIMEZONE)->addDay()->utc()->toDateTimeString();
        $zero = BigDecimal::zero()->toScale(2);
        $services = [];
        foreach (['invoices.issued_at' => 1, 'invoices.voided_at' => -1] as $column => $sign) {
            $lines = SalesInvoices::query($workspace)->where('invoices.currency', 'BDT')
                ->where($column, '>=', $start)->where($column, '<', $end)
                ->join('invoice_items', function (JoinClause $join): void {
                    $join->on('invoice_items.tenant_id', '=', 'invoices.tenant_id')->on('invoice_items.invoice_id', '=', 'invoices.id');
                })->leftJoin('services', function (JoinClause $join): void {
                    $join->on('services.tenant_id', '=', 'invoice_items.tenant_id')->on('services.id', '=', 'invoice_items.service_id');
                })->orderBy('invoice_items.id')
                ->select(['invoice_items.service_id', 'invoice_items.label_snapshot', 'invoice_items.label_en_snapshot', 'invoice_items.quantity',
                    'invoice_items.line_total', 'invoice_items.discount', 'invoice_items.unit_cost_snapshot', 'services.unit_cost']);
            if ($sign < 0) {
                $lines->where('invoices.state', 'void');
            }
            foreach ($lines->cursor() as $line) {
                $key = $line->service_id === null ? 'label:'.$line->label_snapshot : 'service:'.$line->service_id;
                $row = $services[$key] ?? ['quantity' => BigDecimal::zero()->toScale(3), 'sales' => $zero, 'cost' => $zero, 'unknown' => false];
                $quantity = BigDecimal::of((string) $line->quantity)->multipliedBy($sign);
                $unit = $line->unit_cost_snapshot ?? $line->unit_cost;
                $services[$key] = [
                    // The newest line gives the name, so a renamed service shows its current name.
                    'name_bn' => $line->label_snapshot, 'name_en' => $line->label_en_snapshot,
                    'quantity' => $row['quantity']->plus($quantity),
                    'sales' => $row['sales']->plus(BigDecimal::of((string) $line->line_total)->minus((string) $line->discount)->multipliedBy($sign)),
                    'cost' => $unit === null ? $row['cost'] : $row['cost']->plus($quantity->multipliedBy((string) $unit)->toScale(2, RoundingMode::HalfUp)),
                    'unknown' => $row['unknown'] || $unit === null,
                ];
            }
        }
        // A bill made and voided inside the period leaves nothing behind.
        $services = array_filter($services, fn (array $row): bool => ! $row['sales']->isZero() || ! $row['quantity']->isZero());
        $totals = ['sales' => $zero, 'cost' => $zero, 'profit' => $zero, 'unknown' => $zero];
        foreach ($services as $row) {
            $totals['sales'] = $totals['sales']->plus($row['sales']);
            if ($row['unknown']) {
                $totals['unknown'] = $totals['unknown']->plus($row['sales']);

                continue;
            }
            $totals['cost'] = $totals['cost']->plus($row['cost']);
            $totals['profit'] = $totals['profit']->plus($row['sales']->minus($row['cost']));
        }
        // Those whose profit is known first, the best earner at the top; then the rest by what they sold.
        usort($services, fn (array $a, array $b): int => ($a['unknown'] <=> $b['unknown'])
            ?: ($a['unknown'] ? $b['sales']->compareTo($a['sales']) : $b['sales']->minus($b['cost'])->compareTo($a['sales']->minus($a['cost'])))
            ?: strcmp($a['name_bn'], $b['name_bn']));

        return [
            'rows' => array_map(fn (array $row): array => [
                'name_bn' => $row['name_bn'], 'name_en' => $row['name_en'], 'quantity' => (string) $row['quantity'], 'sales' => (string) $row['sales'],
                'cost' => $row['unknown'] ? null : (string) $row['cost'],
                'profit' => $row['unknown'] ? null : (string) $row['sales']->minus($row['cost']),
            ], $services),
            'totals' => array_map(strval(...), $totals),
        ];
    }

    /** @return list<array{id: int, name_bn: string, name_en: ?string, unit: string, price: string, cost: ?string}> the services a shop sells */
    public static function costs(int $tenantId): array
    {
        return DB::table('services')->where('tenant_id', $tenantId)->where('active', true)->whereNull('archived_at')
            ->orderBy('name_bn')->orderBy('id')->get(['id', 'name_bn', 'name_en', 'unit', 'base_price', 'unit_cost'])
            ->map(fn (object $service): array => [
                'id' => (int) $service->id, 'name_bn' => $service->name_bn, 'name_en' => $service->name_en, 'unit' => $service->unit,
                'price' => Money::decimal((string) $service->base_price),
                'cost' => $service->unit_cost === null ? null : Money::decimal((string) $service->unit_cost),
            ])->all();
    }

    /**
     * Saves what one unit of each service costs. An empty one takes the cost away; a service of another shop is passed
     * over.
     *
     * @param  array<int, ?string>  $costs  by service
     */
    public static function saveCosts(int $tenantId, int $actorId, array $costs): void
    {
        DB::transaction(function () use ($tenantId, $actorId, $costs): void {
            $saved = DB::table('services')->where('tenant_id', $tenantId)->whereIn('id', array_keys($costs))->lockForUpdate()->pluck('unit_cost', 'id');
            $changed = 0;
            foreach ($saved as $id => $before) {
                $after = $costs[$id] === null ? null : Money::decimal($costs[$id]);
                if (($before === null ? null : Money::decimal((string) $before)) === $after) {
                    continue;
                }
                DB::table('services')->where('tenant_id', $tenantId)->where('id', $id)->update(['unit_cost' => $after, 'updated_at' => now()]);
                $changed++;
            }
            if ($changed > 0) {
                AuditLog::append('service.costs_saved', 'tenant', $tenantId, $tenantId, $actorId, ['services' => $changed]);
            }
        }, 3);
    }
}
