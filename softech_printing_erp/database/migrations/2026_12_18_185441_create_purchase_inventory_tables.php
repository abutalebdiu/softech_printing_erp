<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $sqlite = DB::connection()->getDriverName() === 'sqlite';
        Schema::create('suppliers', function (Blueprint $table): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->string('name', 160);
            $table->string('phone', 20)->nullable();
            $table->string('email', 191)->nullable();
            $table->text('address')->nullable();
            $table->dateTime('archived_at')->nullable();
            $table->timestamps();

            $table->unique(['tenant_id', 'id']);
            $table->index(['tenant_id', 'name']);
            $table->index(['tenant_id', 'phone']);
        });

        Schema::create('products', function (Blueprint $table) use ($sqlite): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->string('sku', 64);
            $table->string('name_bn', 140);
            $table->string('name_en', 140)->nullable();
            $table->string('unit', 16);
            $sqlite ? $table->string('reorder_qty', 13) : $table->decimal('reorder_qty', 12, 3);
            $table->boolean('active')->default(true);
            $table->timestamps();

            $table->unique(['tenant_id', 'id']);
            $table->unique(['tenant_id', 'sku']);
            $table->index(['tenant_id', 'name_bn']);
        });

        Schema::create('purchases', function (Blueprint $table) use ($sqlite): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('branch_id');
            $table->foreignId('supplier_id');
            $table->foreignId('journal_entry_id')->nullable();
            $table->string('purchase_no', 32);
            $table->string('supplier_name_snapshot', 160);
            $table->string('supplier_reference', 120)->nullable();
            $table->string('state', 24);
            $table->dateTime('purchased_at');
            $table->uuid('receiving_key');
            $sqlite ? $table->string('total', 19) : $table->decimal('total', 18, 2);

            $table->unique(['tenant_id', 'branch_id', 'id'], 'purchases_branch_identity_unique');
            $table->unique(['tenant_id', 'purchase_no']);
            $table->unique(['tenant_id', 'receiving_key']);
            $table->unique(['tenant_id', 'journal_entry_id']);
            $table->index(['tenant_id', 'branch_id', 'purchased_at', 'id'], 'purchases_branch_date_index');
            $table->index(['tenant_id', 'supplier_id', 'purchased_at']);
            $table->foreign(['tenant_id', 'branch_id'])->references(['tenant_id', 'id'])->on('branches')->restrictOnDelete();
            $table->foreign(['tenant_id', 'supplier_id'])->references(['tenant_id', 'id'])->on('suppliers')->restrictOnDelete();
            $table->foreign(['tenant_id', 'journal_entry_id'])->references(['tenant_id', 'id'])->on('journal_entries')->restrictOnDelete();
        });

        Schema::create('purchase_items', function (Blueprint $table) use ($sqlite): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('branch_id');
            $table->foreignId('purchase_id');
            $table->foreignId('product_id');
            $table->string('sku_snapshot', 64);
            $table->string('name_bn_snapshot', 140);
            $table->string('name_en_snapshot', 140)->nullable();
            $table->string('unit_snapshot', 16);
            if ($sqlite) {
                $table->string('quantity', 13);
                $table->string('unit_cost', 19);
                $table->string('line_total', 19);
            } else {
                $table->decimal('quantity', 12, 3);
                $table->decimal('unit_cost', 18, 2);
                $table->decimal('line_total', 18, 2);
            }

            $table->unique(['tenant_id', 'purchase_id', 'product_id'], 'purchase_items_product_unique');
            $table->unique(['tenant_id', 'branch_id', 'product_id', 'id'], 'purchase_items_stock_identity_unique');
            $table->foreign(['tenant_id', 'branch_id', 'purchase_id'], 'purchase_items_branch_purchase_foreign')
                ->references(['tenant_id', 'branch_id', 'id'])->on('purchases')->restrictOnDelete();
            $table->foreign(['tenant_id', 'product_id'])->references(['tenant_id', 'id'])->on('products')->restrictOnDelete();
        });

        Schema::create('stock_movements', function (Blueprint $table) use ($sqlite): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('branch_id');
            $table->foreignId('product_id');
            $table->foreignId('purchase_item_id')->nullable();
            $table->string('source_ref', 80);
            $table->string('movement_type', 24);
            $table->dateTime('occurred_at');
            $table->string('event_key', 80);
            if ($sqlite) {
                $table->string('quantity_delta', 16);
                $table->string('unit_cost', 19)->nullable();
            } else {
                $table->decimal('quantity_delta', 14, 3);
                $table->decimal('unit_cost', 18, 2)->nullable();
            }

            $table->unique(['tenant_id', 'event_key']);
            $table->unique(['tenant_id', 'purchase_item_id']);
            $table->index(['tenant_id', 'branch_id', 'product_id', 'occurred_at'], 'stock_movements_branch_product_index');
            $table->index(['tenant_id', 'product_id']);
            $table->foreign(['tenant_id', 'branch_id'])->references(['tenant_id', 'id'])->on('branches')->restrictOnDelete();
            $table->foreign(['tenant_id', 'product_id'])->references(['tenant_id', 'id'])->on('products')->restrictOnDelete();
            $table->foreign(['tenant_id', 'branch_id', 'product_id', 'purchase_item_id'], 'stock_movements_purchase_item_foreign')
                ->references(['tenant_id', 'branch_id', 'product_id', 'id'])->on('purchase_items')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        if (DB::table('purchases')->exists() || DB::table('products')->exists() || DB::table('suppliers')->exists()) {
            throw new RuntimeException('Purchase and inventory records exist. Rolling back would remove stock or catalog history.');
        }

        Schema::dropIfExists('stock_movements');
        Schema::dropIfExists('purchase_items');
        Schema::dropIfExists('purchases');
        Schema::dropIfExists('products');
        Schema::dropIfExists('suppliers');
    }
};
