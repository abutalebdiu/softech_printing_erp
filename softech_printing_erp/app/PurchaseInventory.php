<?php

namespace App;

use App\Models\User;
use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class PurchaseInventory
{
    public const UNITS = ['item', 'pack', 'ream', 'sheet', 'roll', 'box', 'kg', 'litre'];

    public const QUANTITY_RULE = 'regex:/\A[0-9]{1,9}(?:\.[0-9]{1,3})?\z/';

    public static function suppliers(object $workspace): Builder
    {
        return DB::table('suppliers')->where('tenant_id', $workspace->tenant_id);
    }

    public static function products(object $workspace): Builder
    {
        return DB::table('products')->where('products.tenant_id', $workspace->tenant_id);
    }

    public static function receipts(object $workspace): Builder
    {
        return DB::table('purchases')->where('tenant_id', $workspace->tenant_id)->where('branch_id', $workspace->branch_id);
    }

    public static function stock(object $workspace): Builder
    {
        $balance = StockMovements::withBalance(StockMovements::query($workspace)->whereColumn('stock_movements.product_id', 'products.id'));

        return self::products($workspace)->select('products.*')->selectSub($balance, 'on_hand_minor');
    }

    public static function productHasMovements(object $workspace, int $product): bool
    {
        return DB::table('stock_movements')->where('tenant_id', $workspace->tenant_id)->where('product_id', $product)->exists();
    }

    public static function digits(string $value): string
    {
        return str_replace(mb_str_split('০১২৩৪৫৬৭৮৯'), str_split('0123456789'), trim($value));
    }

    /** @param array{branch_id: int, name: string, phone?: ?string, email?: ?string, address?: ?string} $input */
    public static function saveSupplier(object $workspace, User $actor, array $input, ?int $supplier): void
    {
        DB::transaction(function () use ($workspace, $actor, $input, $supplier): void {
            self::lockForWrite($workspace, $actor, (int) $input['branch_id']);
            $fields = ['name' => $input['name'], 'phone' => $input['phone'] ?? null, 'email' => $input['email'] ?? null, 'address' => $input['address'] ?? null];
            $query = self::suppliers($workspace);
            if ($supplier === null) {
                $id = $query->insertGetId(['tenant_id' => $workspace->tenant_id, ...$fields, 'created_at' => now(), 'updated_at' => now()]);
                AuditLog::append('supplier.created', 'supplier', $id, $workspace->tenant_id, $actor->getKey(), []);

                return;
            }

            $query->where('id', $supplier);
            $record = (clone $query)->lockForUpdate()->firstOrFail();
            if ($record->archived_at !== null) {
                throw ValidationException::withMessages(['inventory' => __('purchase_inventory.supplier_archived')]);
            }
            if (array_diff_assoc($fields, (array) $record) !== []) {
                $query->update([...$fields, 'updated_at' => now()]);
                AuditLog::append('supplier.updated', 'supplier', $supplier, $workspace->tenant_id, $actor->getKey(), []);
            }
        }, 3);
    }

    public static function archiveSupplier(object $workspace, User $actor, int $branch, int $supplier, bool $archive): void
    {
        DB::transaction(function () use ($workspace, $actor, $branch, $supplier, $archive): void {
            self::lockForWrite($workspace, $actor, $branch);
            $query = self::suppliers($workspace)->where('id', $supplier);
            $record = (clone $query)->lockForUpdate()->firstOrFail();
            if (($record->archived_at !== null) === $archive) {
                return;
            }
            $query->update(['archived_at' => $archive ? now() : null, 'updated_at' => now()]);
            AuditLog::append($archive ? 'supplier.archived' : 'supplier.restored', 'supplier', $supplier, $workspace->tenant_id, $actor->getKey(), []);
        }, 3);
    }

    /** @param array{branch_id: int, sku: string, name_bn: string, name_en?: ?string, unit: string, reorder_qty: string, active: bool} $input */
    public static function saveProduct(object $workspace, User $actor, array $input, ?int $product): void
    {
        DB::transaction(function () use ($workspace, $actor, $input, $product): void {
            self::lockForWrite($workspace, $actor, (int) $input['branch_id']);
            $query = self::products($workspace);
            $record = $product === null ? null : (clone $query)->where('id', $product)->lockForUpdate()->firstOrFail();
            if ($record !== null && $record->unit !== $input['unit'] && self::productHasMovements($workspace, $product)) {
                throw ValidationException::withMessages(['unit' => __('purchase_inventory.unit_locked')]);
            }
            if ((clone $query)->where('sku', $input['sku'])->when($product !== null, fn (Builder $rows) => $rows->where('id', '!=', $product))->exists()) {
                throw ValidationException::withMessages(['sku' => __('purchase_inventory.sku_exists')]);
            }
            $fields = [
                'sku' => $input['sku'], 'name_bn' => $input['name_bn'], 'name_en' => $input['name_en'] ?? null, 'unit' => $input['unit'],
                'reorder_qty' => (string) BigDecimal::of($input['reorder_qty'])->toScale(3), 'active' => (bool) $input['active'],
            ];
            if ($record === null) {
                $id = $query->insertGetId(['tenant_id' => $workspace->tenant_id, ...$fields, 'created_at' => now(), 'updated_at' => now()]);
                AuditLog::append('product.created', 'product', $id, $workspace->tenant_id, $actor->getKey(), []);
            } elseif (array_diff_assoc($fields, (array) $record) !== []) {
                $query->where('id', $product)->update([...$fields, 'updated_at' => now()]);
                AuditLog::append('product.updated', 'product', $product, $workspace->tenant_id, $actor->getKey(), []);
            }
        }, 3);
    }

    /** @param array{branch_id: int, supplier_id: int, received_on: string, reference?: ?string, receiving_key: string, items: list<array{product_id: int, quantity: string, unit_cost: string, unit: string}>} $input */
    public static function receive(object $workspace, User $actor, array $input): int
    {
        $lines = [];
        $total = BigDecimal::zero()->toScale(2);
        foreach ($input['items'] as $index => $line) {
            $quantity = BigDecimal::of($line['quantity'])->toScale(3);
            if (! $quantity->isPositive()) {
                throw ValidationException::withMessages(['items.'.$index.'.quantity' => __('purchase_inventory.positive_quantity')]);
            }
            $price = Money::decimal($line['unit_cost']);
            $lineTotal = $quantity->multipliedBy($price)->toScale(2, RoundingMode::HalfUp);
            $lines[(int) $line['product_id']] = ['quantity' => (string) $quantity, 'unit_cost' => $price, 'unit' => $line['unit'],
                'line_total' => (string) $lineTotal, 'index' => $index];
            $total = $total->plus($lineTotal);
        }
        if ($total->isGreaterThan('9999999999999999.99')) {
            throw ValidationException::withMessages(['inventory' => __('purchase_inventory.total_limit')]);
        }

        return DB::transaction(function () use ($workspace, $actor, $input, $lines, $total): int {
            self::lockForWrite($workspace, $actor, (int) $input['branch_id']);
            $tenant = $workspace->tenant_id;
            $branch = $workspace->branch_id;
            $supplierId = (int) $input['supplier_id'];
            $date = CarbonImmutable::parse($input['received_on'].' 12:00:00', Cashbook::TIMEZONE)->utc();
            $reference = $input['reference'] ?? null;
            $purchases = DB::table('purchases')->where('tenant_id', $tenant);
            $recorded = (clone $purchases)->where('receiving_key', $input['receiving_key'])->first();
            if ($recorded !== null) {
                if ((int) $recorded->branch_id !== (int) $branch || (int) $recorded->supplier_id !== $supplierId
                    || $recorded->purchased_at !== $date->toDateTimeString() || $recorded->supplier_reference !== $reference
                    || ! self::sameLines($tenant, $recorded->id, $lines)) {
                    throw ValidationException::withMessages(['inventory' => __('purchase_inventory.changed_submission')]);
                }

                return (int) $recorded->id;
            }

            $supplier = self::suppliers($workspace)->where('id', $supplierId)->whereNull('archived_at')->lockForUpdate()->first();
            if ($supplier === null) {
                throw ValidationException::withMessages(['supplier_id' => __('purchase_inventory.supplier_unavailable')]);
            }
            $products = self::products($workspace)->whereIn('id', array_keys($lines))->where('active', true)->orderBy('id')
                ->lockForUpdate()->get(['id', 'sku', 'name_bn', 'name_en', 'unit'])->keyBy('id');
            foreach ($lines as $product => $line) {
                if (! $products->has($product)) {
                    throw ValidationException::withMessages(['items.'.$line['index'].'.product_id' => __('purchase_inventory.product_unavailable')]);
                }
                if ($products->get($product)->unit !== $line['unit']) {
                    throw ValidationException::withMessages(['items.'.$line['index'].'.product_id' => __('purchase_inventory.unit_changed')]);
                }
            }

            $last = (clone $purchases)->orderByDesc('id')->value('purchase_no');
            $sequence = $last === null ? 1 : (int) substr($last, strlen('PUR-')) + 1;
            $number = 'PUR-'.str_pad((string) $sequence, 8, '0', STR_PAD_LEFT);
            $purchase = $purchases->insertGetId([
                'tenant_id' => $tenant, 'branch_id' => $branch, 'supplier_id' => $supplierId, 'purchase_no' => $number,
                'supplier_name_snapshot' => $supplier->name, 'supplier_reference' => $reference, 'purchased_at' => $date,
                'receiving_key' => $input['receiving_key'], 'state' => 'received', 'total' => (string) $total,
            ]);
            $movements = [];
            foreach ($lines as $id => $line) {
                $product = $products->get($id);
                $item = DB::table('purchase_items')->insertGetId([
                    'tenant_id' => $tenant, 'branch_id' => $branch, 'purchase_id' => $purchase, 'product_id' => $id,
                    'sku_snapshot' => $product->sku, 'name_bn_snapshot' => $product->name_bn,
                    'name_en_snapshot' => $product->name_en, 'unit_snapshot' => $product->unit,
                    'quantity' => $line['quantity'], 'unit_cost' => $line['unit_cost'], 'line_total' => $line['line_total'],
                ]);
                $movements[] = [
                    'tenant_id' => $tenant, 'branch_id' => $branch, 'product_id' => $id, 'purchase_item_id' => $item,
                    'source_ref' => (string) $purchase, 'movement_type' => 'purchase_receipt', 'quantity_delta' => $line['quantity'],
                    'unit_cost' => $line['unit_cost'], 'occurred_at' => $date, 'event_key' => 'purchase-item:'.$item,
                ];
            }
            DB::table('stock_movements')->insert($movements);
            AuditLog::append('purchase.received', 'purchase', $purchase, $tenant, $actor->getKey(), ['branch_id' => $branch, 'purchase_no' => $number]);

            return $purchase;
        }, 3);
    }

    /**
     * Takes a wrong receipt back with a reason: it stays on the list marked void, and each of its goods leaves stock
     * with its own movement. Goods that are no longer in stock cannot leave it, so the right receipt is added first.
     * Asking again for a receipt that is already void changes nothing.
     */
    public static function void(object $workspace, User $actor, int $branch, int $purchase, string $reason): void
    {
        DB::transaction(function () use ($workspace, $actor, $branch, $purchase, $reason): void {
            self::lockForWrite($workspace, $actor, $branch);
            $tenant = (int) $workspace->tenant_id;
            $receipt = self::receipts($workspace)->where('id', $purchase)->lockForUpdate()->firstOrFail();
            if ($receipt->state === 'void') {
                return;
            }
            $items = DB::table('purchase_items')->where('tenant_id', $tenant)->where('branch_id', $workspace->branch_id)
                ->where('purchase_id', $purchase)->orderBy('product_id')->get();
            self::products($workspace)->whereIn('id', $items->pluck('product_id')->all())->orderBy('id')->lockForUpdate()->get(['id']);

            $now = now();
            $movements = [];
            foreach ($items as $item) {
                $quantity = BigDecimal::of((string) $item->quantity)->toScale(3);
                $onHand = BigDecimal::of(StockMovements::state($workspace, (int) $item->product_id)['onHand']);
                if ($quantity->isGreaterThan($onHand)) {
                    throw ValidationException::withMessages(['reason' => __('purchase_inventory.void_stock', ['product' => $item->sku_snapshot])]);
                }
                $movements[] = [
                    'tenant_id' => $tenant, 'branch_id' => $workspace->branch_id, 'product_id' => $item->product_id,
                    'source_ref' => (string) $purchase, 'movement_type' => 'purchase_void', 'quantity_delta' => (string) $quantity->negated(),
                    'balance_before' => (string) $onHand, 'unit_cost' => Money::decimal((string) $item->unit_cost),
                    'reason' => $receipt->purchase_no.' · '.$reason, 'occurred_at' => $now, 'event_key' => 'purchase-void:'.$item->id,
                ];
            }
            DB::table('stock_movements')->insert($movements);
            DB::table('purchases')->where('tenant_id', $tenant)->where('id', $purchase)->update([
                'state' => 'void', 'voided_at' => $now, 'voided_by' => $actor->getKey(), 'void_reason' => $reason,
            ]);
            AuditLog::append('purchase.voided', 'purchase', $purchase, $tenant, $actor->getKey(), [
                'branch_id' => $workspace->branch_id, 'purchase_no' => $receipt->purchase_no,
            ]);
        }, 3);
    }

    private static function sameLines(int $tenant, int $purchase, array $lines): bool
    {
        $stored = DB::table('purchase_items')->where('tenant_id', $tenant)->where('purchase_id', $purchase)
            ->get(['product_id', 'quantity', 'unit_cost', 'unit_snapshot'])->keyBy('product_id');
        if (count($lines) !== $stored->count()) {
            return false;
        }
        foreach ($lines as $id => $line) {
            $previous = $stored->get($id);
            if ($previous === null || (string) BigDecimal::of((string) $previous->quantity)->toScale(3) !== $line['quantity']
                || Money::decimal((string) $previous->unit_cost) !== $line['unit_cost'] || $previous->unit_snapshot !== $line['unit']) {
                return false;
            }
        }

        return true;
    }

    public static function lockForWrite(object $workspace, User $actor, int $branch): void
    {
        if ($branch !== (int) $workspace->branch_id) {
            throw ValidationException::withMessages(['branch_id' => __('purchase_inventory.branch_changed')]);
        }
        SalesInvoices::lockWorkspace($workspace, $actor);
        abort_unless(ShopExpenses::canManage($actor, $workspace->tenant_id), 403);
    }
}
