<?php

namespace App\Http\Controllers;

use App\Cashbook;
use App\CustomerProfiles;
use App\Http\Requests\ReceivePurchaseRequest;
use App\Http\Requests\RecordStockMovementRequest;
use App\InvoicePayments;
use App\ListQuery;
use App\Money;
use App\PurchaseInventory;
use App\ShopExpenses;
use App\StockMovements;
use Brick\Math\BigDecimal;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class PurchaseInventoryController extends Controller
{
    public function stock(Request $request): Response
    {
        $workspace = $this->workspace($request);
        $term = ListQuery::term($request);
        $order = ListQuery::sort($request, ['sku' => 'asc', 'onhand' => 'asc'], 'sku');
        $listing = PurchaseInventory::stock($workspace);
        ListQuery::contains($listing, $term, ['products.sku', 'products.name_bn', 'products.name_en']);
        if ($order['sort'] === 'onhand') {
            $listing->orderBy('on_hand_minor', $order['dir'])->orderBy('products.sku');
        } else {
            $listing->orderBy('products.sku', $order['dir']);
        }
        $rows = $listing->paginate(25)->appends(ListQuery::carried($request, $term, $order))->through(function (object $row): array {
            $onHand = BigDecimal::of((string) $row->on_hand_minor)->withPointMovedLeft(3)->toScale(3);
            $reorder = BigDecimal::of((string) $row->reorder_qty);

            return ['kind' => 'stock', ...$this->productChoice($row), 'active' => (bool) $row->active, 'onHand' => (string) $onHand,
                'low' => $row->active && $reorder->isPositive() && $onHand->isLessThanOrEqualTo($reorder),
                'url' => route('inventory.products.edit', $row->id), 'movementsUrl' => route('inventory.stock.show', $row->id)];
        });

        return Inertia::render('InventoryDirectory', [
            ...$this->view($workspace, 'stock'), 'records' => $rows, 'query' => ['q' => $term, ...$order], 'createUrl' => route('inventory.products.create'),
        ]);
    }

    public function stockMovements(Request $request, int $product): Response
    {
        $workspace = $this->workspace($request);

        return DB::transaction(function () use ($workspace, $product): Response {
            $row = PurchaseInventory::products($workspace)->where('id', $product)->firstOrFail();
            $stock = StockMovements::state($workspace, $product);
            $movements = StockMovements::query($workspace)->where('stock_movements.product_id', $product)
                ->leftJoin('purchase_items', function (JoinClause $join): void {
                    $join->on('purchase_items.tenant_id', '=', 'stock_movements.tenant_id')->on('purchase_items.branch_id', '=', 'stock_movements.branch_id')
                        ->on('purchase_items.product_id', '=', 'stock_movements.product_id')->on('purchase_items.id', '=', 'stock_movements.purchase_item_id');
                })->leftJoin('purchases', function (JoinClause $join): void {
                    $join->on('purchases.tenant_id', '=', 'purchase_items.tenant_id')->on('purchases.branch_id', '=', 'purchase_items.branch_id')
                        ->on('purchases.id', '=', 'purchase_items.purchase_id');
                })->orderByDesc('stock_movements.id')->simplePaginate(25, ['stock_movements.*', 'purchases.id as receipt_id', 'purchases.purchase_no'])
                ->through(function (object $movement): array {
                    $before = $movement->balance_before === null ? null : BigDecimal::of((string) $movement->balance_before)->toScale(3);

                    return ['id' => (int) $movement->id, 'kind' => $movement->movement_type, 'quantity' => (string) $movement->quantity_delta,
                        'before' => $before === null ? null : (string) $before, 'after' => $before === null ? null : (string) $before->plus((string) $movement->quantity_delta),
                        'reason' => $movement->reason, 'date' => $this->receivedOn($movement->occurred_at),
                        'receipt' => $movement->receipt_id === null ? null : ['number' => $movement->purchase_no, 'url' => route('inventory.purchases.show', $movement->receipt_id)]];
                });

            return Inertia::render('ProductStockMovements', [
                ...$this->view($workspace, 'stock'), 'product' => $this->productChoice($row), 'stock' => $stock, 'movements' => $movements,
                'submission' => Str::uuid()->toString(), 'postUrl' => route('inventory.stock.post', $product),
            ]);
        });
    }

    public function recordStockMovement(RecordStockMovementRequest $request, int $product): RedirectResponse
    {
        $input = $request->validated();
        try {
            $id = StockMovements::record($request->attributes->get('salesWorkspace'), $request->user(), $product, $input);
        } catch (ValidationException $error) {
            return to_route('inventory.stock.show', $product)->withErrors($error->errors());
        }

        $message = $id === null ? 'stock_movements.no_difference' : ($input['action'] === 'count' ? 'stock_movements.adjusted' : 'stock_movements.issued');

        return to_route('inventory.stock.show', $product)->with('status', __($message));
    }

    public function suppliers(Request $request): Response
    {
        $workspace = $this->workspace($request);
        $term = ListQuery::term($request);
        $order = ListQuery::sort($request, ['name' => 'asc'], 'name');
        $rows = ListQuery::contains(PurchaseInventory::suppliers($workspace), $term, ['name', 'phone'])->orderBy('name', $order['dir'])->orderBy('id')
            ->paginate(25)->appends(ListQuery::carried($request, $term, $order))->through(fn (object $row): array => [
                'kind' => 'suppliers', 'id' => (int) $row->id, 'name' => $row->name, 'phone' => $row->phone,
                'archived' => $row->archived_at !== null, 'url' => route('inventory.suppliers.edit', $row->id),
            ]);

        return Inertia::render('InventoryDirectory', [
            ...$this->view($workspace, 'suppliers'), 'records' => $rows, 'query' => ['q' => $term, ...$order], 'createUrl' => route('inventory.suppliers.create'),
        ]);
    }

    public function purchases(Request $request): Response
    {
        $workspace = $this->workspace($request);
        $term = ListQuery::term($request);
        $order = ListQuery::sort($request, ['date' => 'desc', 'total' => 'desc'], 'date');
        $listing = ListQuery::contains(PurchaseInventory::receipts($workspace), $term, ['purchase_no', 'supplier_name_snapshot']);
        if ($order['sort'] === 'total') {
            $listing->orderByRaw(InvoicePayments::minorUnits('purchases.total').' '.$order['dir'])->orderByDesc('id');
        } else {
            $listing->orderBy('purchased_at', $order['dir'])->orderBy('id', $order['dir']);
        }
        $rows = $listing->paginate(25)->appends(ListQuery::carried($request, $term, $order))->through(fn (object $row): array => [
            'kind' => 'purchases', 'id' => (int) $row->id, 'number' => $row->purchase_no, 'supplier' => $row->supplier_name_snapshot,
            'date' => $this->receivedOn($row->purchased_at), 'total' => Money::decimal((string) $row->total),
            'url' => route('inventory.purchases.show', $row->id), 'void' => $row->state === 'void',
        ]);

        return Inertia::render('InventoryDirectory', [
            ...$this->view($workspace, 'purchases'), 'records' => $rows, 'query' => ['q' => $term, ...$order], 'createUrl' => route('inventory.purchases.create'),
        ]);
    }

    public function productForm(Request $request, ?int $product = null): Response
    {
        $workspace = $this->workspace($request);
        $row = $product === null ? null : PurchaseInventory::products($workspace)->where('id', $product)->firstOrFail();

        return Inertia::render('InventoryMasterForm', [
            ...$this->view($workspace, 'stock'), 'postUrl' => $product === null ? route('inventory.products.store') : route('inventory.products.update', $product),
            'record' => $row === null ? null : [...$this->productChoice($row), 'reorder_qty' => (string) $row->reorder_qty,
                'active' => (bool) $row->active, 'unitLocked' => PurchaseInventory::productHasMovements($workspace, $product)],
        ]);
    }

    public function supplierForm(Request $request, ?int $supplier = null): Response
    {
        $workspace = $this->workspace($request);
        $row = $supplier === null ? null : PurchaseInventory::suppliers($workspace)->where('id', $supplier)->firstOrFail();

        return Inertia::render('InventoryMasterForm', [
            ...$this->view($workspace, 'suppliers'), 'postUrl' => $supplier === null ? route('inventory.suppliers.store') : route('inventory.suppliers.update', $supplier),
            'stateUrl' => $row === null ? null : route('inventory.suppliers.state', [$supplier, $row->archived_at === null ? 'archive' : 'restore']),
            'record' => $row === null ? null : ['name' => $row->name, 'phone' => $row->phone, 'email' => $row->email, 'address' => $row->address,
                'archived' => $row->archived_at !== null],
        ]);
    }

    public function saveProduct(Request $request, ?int $product = null): RedirectResponse
    {
        $workspace = $this->workspace($request);
        if (is_string($request->input('sku'))) {
            $request->merge(['sku' => Str::upper(trim($request->input('sku')))]);
        }
        if (is_string($request->input('reorder_qty'))) {
            $request->merge(['reorder_qty' => PurchaseInventory::digits($request->input('reorder_qty'))]);
        }
        try {
            $input = $request->validate([
                'branch_id' => ['required', 'integer', 'min:1'], 'sku' => ['required', 'string', 'max:64', 'regex:/\A[A-Z0-9][A-Z0-9._-]*\z/'],
                'name_bn' => ['required', 'string', 'max:140'], 'name_en' => ['nullable', 'string', 'max:140'],
                'unit' => ['required', 'string', Rule::in(PurchaseInventory::UNITS)],
                'reorder_qty' => ['required', 'string', PurchaseInventory::QUANTITY_RULE], 'active' => ['required', 'boolean'],
            ], [], __('purchase_inventory.fields'));
            PurchaseInventory::saveProduct($workspace, $request->user(), $input, $product);
        } catch (ValidationException $error) {
            return ($product === null ? to_route('inventory.products.create') : to_route('inventory.products.edit', $product))->withErrors($error->errors());
        }

        return to_route('inventory.stock')->with('status', __('purchase_inventory.product_saved'));
    }

    public function saveSupplier(Request $request, ?int $supplier = null): RedirectResponse
    {
        $workspace = $this->workspace($request);
        if (is_string($request->input('phone'))) {
            $request->merge(['phone' => CustomerProfiles::normalizePhone($request->input('phone'))]);
        }
        try {
            $input = $request->validate([
                'branch_id' => ['required', 'integer', 'min:1'], 'name' => ['required', 'string', 'max:160'],
                'phone' => ['nullable', 'string', 'regex:'.CustomerProfiles::PHONE_PATTERN],
                'email' => ['nullable', 'email:rfc', 'max:191'], 'address' => ['nullable', 'string', 'max:500'],
            ], ['phone.regex' => __('customers.phone_format')], __('purchase_inventory.fields'));
            PurchaseInventory::saveSupplier($workspace, $request->user(), $input, $supplier);
        } catch (ValidationException $error) {
            return ($supplier === null ? to_route('inventory.suppliers.create') : to_route('inventory.suppliers.edit', $supplier))->withErrors($error->errors());
        }

        return to_route('inventory.suppliers.index')->with('status', __('purchase_inventory.supplier_saved'));
    }

    public function supplierState(Request $request, int $supplier, string $action): RedirectResponse
    {
        $workspace = $this->workspace($request);
        try {
            $input = $request->validate(['branch_id' => ['required', 'integer', 'min:1']], [], __('purchase_inventory.fields'));
            PurchaseInventory::archiveSupplier($workspace, $request->user(), (int) $input['branch_id'], $supplier, $action === 'archive');
        } catch (ValidationException $error) {
            return to_route('inventory.suppliers.edit', $supplier)->withErrors($error->errors());
        }

        return to_route('inventory.suppliers.index')->with('status', __($action === 'archive' ? 'purchase_inventory.archived' : 'purchase_inventory.restored'));
    }

    public function purchaseForm(Request $request): Response
    {
        $workspace = $this->workspace($request);

        return Inertia::render('PurchaseReceiveForm', [
            ...$this->view($workspace, 'purchases'), 'today' => Cashbook::today(), 'receivingKey' => Str::uuid()->toString(),
            'suppliers' => $this->choices($workspace, 'supplier', ''), 'products' => $this->choices($workspace, 'product', ''),
            'postUrl' => route('inventory.purchases.receive'), 'lookupUrl' => route('inventory.purchases.lookup'),
        ]);
    }

    public function lookup(Request $request): JsonResponse
    {
        $workspace = $this->workspace($request);
        $input = $request->validate(['type' => ['required', 'in:supplier,product'], 'term' => ['nullable', 'string', 'max:160']]);

        return response()->json($this->choices($workspace, $input['type'], $input['term'] ?? ''));
    }

    public function receive(ReceivePurchaseRequest $request): RedirectResponse
    {
        try {
            $id = PurchaseInventory::receive($request->attributes->get('salesWorkspace'), $request->user(), $request->validated());
        } catch (ValidationException $error) {
            return to_route('inventory.purchases.create')->withErrors($error->errors());
        }

        return to_route('inventory.purchases.show', $id)->with('status', __('purchase_inventory.received'));
    }

    public function show(Request $request, int $purchase): Response
    {
        $workspace = $this->workspace($request);
        $receipt = PurchaseInventory::receipts($workspace)->where('id', $purchase)->firstOrFail();
        $items = DB::table('purchase_items')->where('tenant_id', $workspace->tenant_id)->where('branch_id', $workspace->branch_id)
            ->where('purchase_id', $purchase)->orderBy('id')->get()->map(fn (object $row): array => [
                'id' => (int) $row->id, 'sku' => $row->sku_snapshot, 'name_bn' => $row->name_bn_snapshot,
                'name_en' => $row->name_en_snapshot, 'unit' => $row->unit_snapshot, 'quantity' => (string) $row->quantity,
                'unitCost' => Money::decimal((string) $row->unit_cost), 'total' => Money::decimal((string) $row->line_total),
            ]);

        return Inertia::render('PurchaseReceipt', [
            ...$this->view($workspace, 'purchases'), 'number' => $receipt->purchase_no, 'supplier' => $receipt->supplier_name_snapshot,
            'reference' => $receipt->supplier_reference, 'date' => $this->receivedOn($receipt->purchased_at),
            'total' => Money::decimal((string) $receipt->total), 'items' => $items,
            'voided' => $receipt->state === 'void' ? ['reason' => $receipt->void_reason, 'date' => $this->receivedOn($receipt->voided_at)] : null,
            'voidUrl' => $receipt->state === 'void' ? null : route('inventory.purchases.void', $purchase),
        ]);
    }

    public function void(Request $request, int $purchase): RedirectResponse
    {
        $workspace = $this->workspace($request);
        $input = $request->validate(
            ['branch_id' => ['required', 'integer'], 'reason' => ['required', 'string', 'max:200']],
            [], ['reason' => __('purchase_inventory.void_reason')],
        );

        try {
            PurchaseInventory::void($workspace, $request->user(), (int) $input['branch_id'], $purchase, $input['reason']);
        } catch (ValidationException $error) {
            return to_route('inventory.purchases.show', $purchase)->withErrors($error->errors());
        }

        return to_route('inventory.purchases.show', $purchase)->with('status', __('purchase_inventory.voided'));
    }

    private function choices(object $workspace, string $type, string $term): array
    {
        $pattern = strtr($term, ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
        if ($type === 'supplier') {
            $rows = PurchaseInventory::suppliers($workspace)->whereNull('archived_at')
                ->when($term !== '', fn (Builder $query) => $query->whereRaw("name LIKE ? ESCAPE '!'", [$pattern]))
                ->orderBy('name')->orderBy('id')->limit(21)->get(['id', 'name']);
            $entries = $rows->take(20)->map(fn (object $row): array => ['id' => (int) $row->id, 'name' => $row->name])->values();
        } else {
            $rows = PurchaseInventory::products($workspace)->where('active', true)
                ->when($term !== '', fn (Builder $query) => $query->where(fn (Builder $names) => $names
                    ->whereRaw("sku LIKE ? ESCAPE '!'", [Str::upper($pattern)])->orWhereRaw("name_bn LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("name_en LIKE ? ESCAPE '!'", [$pattern])))
                ->orderBy('sku')->limit(21)->get(['id', 'sku', 'name_bn', 'name_en', 'unit']);
            $entries = $rows->take(20)->map(fn (object $row): array => $this->productChoice($row))->values();
        }

        return ['entries' => $entries, 'hasMore' => $rows->count() > 20];
    }

    private function productChoice(object $row): array
    {
        return ['id' => (int) $row->id, 'sku' => $row->sku, 'name_bn' => $row->name_bn, 'name_en' => $row->name_en, 'unit' => $row->unit];
    }

    private function workspace(Request $request): object
    {
        $workspace = $request->attributes->get('salesWorkspace');
        abort_unless(ShopExpenses::canManage($request->user(), $workspace->tenant_id), 403);

        return $workspace;
    }

    private function view(object $workspace, string $tab): array
    {
        return [
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en, 'branch_bn' => $workspace->branch_bn, 'branch_en' => $workspace->branch_en],
            'branchId' => (int) $workspace->branch_id, 'tab' => $tab,
            'nav' => ['stock' => route('inventory.stock'), 'suppliers' => route('inventory.suppliers.index'), 'purchases' => route('inventory.purchases.index')],
        ];
    }

    private function receivedOn(string $date): string
    {
        return Carbon::parse($date, 'UTC')->setTimezone(Cashbook::TIMEZONE)->toDateString();
    }
}
