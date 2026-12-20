<?php

namespace App;

use App\Models\User;
use Brick\Math\BigDecimal;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class StockMovements
{
    public const QUANTITY_RULE = 'regex:/\A[0-9]{1,11}(?:\.[0-9]{1,3})?\z/';

    public static function query(object $workspace): Builder
    {
        return DB::table('stock_movements')->where('stock_movements.tenant_id', $workspace->tenant_id)
            ->where('stock_movements.branch_id', $workspace->branch_id);
    }

    public static function withBalance(Builder $query): Builder
    {
        // Stored quantities have three decimal places. Sum integer thousandths to keep SQLite exact.
        return $query->selectRaw("COALESCE(SUM(CAST(REPLACE(stock_movements.quantity_delta, '.', '') AS DECIMAL(14, 0))), 0) AS on_hand_minor");
    }

    /** @return array{onHand: string, revision: string} */
    public static function state(object $workspace, int $product): array
    {
        $state = self::withBalance(self::query($workspace)->where('stock_movements.product_id', $product))
            ->selectRaw('COALESCE(MAX(stock_movements.id), 0) AS revision')->first();

        return ['onHand' => (string) BigDecimal::of((string) $state->on_hand_minor)->withPointMovedLeft(3)->toScale(3),
            'revision' => (string) $state->revision];
    }

    /** @param array{branch_id: int, action: string, unit: string, quantity: string, reason?: ?string, submission: string, revision: string} $input */
    public static function record(object $workspace, User $actor, int $product, array $input): ?int
    {
        $quantity = BigDecimal::of($input['quantity'])->toScale(3);
        $counting = $input['action'] === 'count';
        $kind = $counting ? 'count_adjustment' : 'issue';
        $reason = $input['reason'] ?? null;
        if (! $counting && $quantity->isZero()) {
            throw ValidationException::withMessages(['quantity' => __('purchase_inventory.positive_quantity')]);
        }

        return DB::transaction(function () use ($workspace, $actor, $product, $input, $quantity, $counting, $kind, $reason): ?int {
            PurchaseInventory::lockForWrite($workspace, $actor, (int) $input['branch_id']);
            $record = PurchaseInventory::products($workspace)->where('products.id', $product)->lockForUpdate()->firstOrFail();
            if ($record->unit !== $input['unit']) {
                throw ValidationException::withMessages(['unit' => __('purchase_inventory.unit_changed')]);
            }

            $eventKey = 'manual:'.$input['submission'];
            $saved = DB::table('stock_movements')->where('tenant_id', $workspace->tenant_id)->where('event_key', $eventKey)->first();
            if ($saved !== null) {
                $delta = BigDecimal::of((string) $saved->quantity_delta);
                $original = $counting ? BigDecimal::of((string) $saved->balance_before)->plus($delta) : $delta->negated();
                if ((int) $saved->branch_id !== (int) $workspace->branch_id || (int) $saved->product_id !== $product
                    || $saved->movement_type !== $kind || $saved->reason !== $reason || ! $original->isEqualTo($quantity)) {
                    throw ValidationException::withMessages(['inventory' => __('stock_movements.changed_submission')]);
                }

                return (int) $saved->id;
            }

            $state = self::state($workspace, $product);
            $before = BigDecimal::of($state['onHand']);
            if ($counting && $state['revision'] !== $input['revision']) {
                throw ValidationException::withMessages(['revision' => __('stock_movements.count_changed')]);
            }
            if (! $counting && $quantity->isGreaterThan($before)) {
                throw ValidationException::withMessages(['quantity' => __('stock_movements.insufficient_stock')]);
            }
            $delta = $counting ? $quantity->minus($before) : $quantity->negated();
            if ($delta->isZero()) {
                return null;
            }
            if ($delta->abs()->isGreaterThan('99999999999.999')) {
                throw ValidationException::withMessages(['quantity' => __('stock_movements.quantity_limit')]);
            }

            $id = DB::table('stock_movements')->insertGetId([
                'tenant_id' => $workspace->tenant_id, 'branch_id' => $workspace->branch_id, 'product_id' => $product,
                'source_ref' => $input['submission'], 'event_key' => $eventKey, 'movement_type' => $kind,
                'quantity_delta' => (string) $delta, 'balance_before' => (string) $before, 'reason' => $reason, 'occurred_at' => now(),
            ]);
            AuditLog::append($counting ? 'stock.count_adjusted' : 'stock.issued', 'stock_movement', $id, $workspace->tenant_id, $actor->getKey(), [
                'branch_id' => $workspace->branch_id, 'product_id' => $product, 'quantity_delta' => (string) $delta,
            ]);

            return $id;
        }, 3);
    }
}
