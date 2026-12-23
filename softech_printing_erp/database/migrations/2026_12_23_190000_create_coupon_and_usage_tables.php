<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * FR-01-11. Both tables are in the approved table catalogue. A coupon is a discount code the platform
     * team gives out; tenant_id stays empty for those and is there for shop-level coupons of a later module.
     * A redemption is written to usage_logs, which is only ever added to. The payment keeps the discount
     * it was given, so a later change to a coupon never rewrites a payment that already exists.
     */
    public function up(): void
    {
        $sqlite = DB::connection()->getDriverName() === 'sqlite';

        Schema::create('coupons', function (Blueprint $table) use ($sqlite): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->nullable()->constrained()->restrictOnDelete();
            $table->string('scope_key', 64);
            $table->string('code', 40);
            $table->string('discount_type', 16);
            $sqlite ? $table->string('value', 19) : $table->decimal('value', 18, 2);
            $table->unsignedInteger('max_uses')->nullable();
            $table->dateTime('starts_at');
            $table->dateTime('ends_at');
            $table->boolean('active')->default(true);
            $table->timestamps();

            $table->unique(['scope_key', 'code']);
            $table->index(['scope_key', 'id'], 'coupons_listing');
        });

        Schema::create('usage_logs', function (Blueprint $table) use ($sqlite): void {
            $table->engine('InnoDB');
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('subscription_id')->nullable();
            $table->string('module_code', 8);
            $table->string('metric', 32);
            $sqlite ? $table->string('units', 16) : $table->decimal('units', 14, 3);
            $table->dateTime('occurred_at');
            $table->string('event_key', 100);
            $table->dateTime('created_at');

            $table->unique(['tenant_id', 'event_key']);
            $table->index(['tenant_id', 'module_code', 'metric', 'occurred_at'], 'usage_logs_metric_index');
            $table->foreign(['tenant_id', 'subscription_id'])->references(['tenant_id', 'id'])->on('subscriptions')->restrictOnDelete();
        });

        Schema::table('subscription_payments', function (Blueprint $table) use ($sqlite): void {
            $table->unsignedBigInteger('coupon_id')->nullable();
            $sqlite ? $table->string('discount_amount', 19)->default('0.00') : $table->decimal('discount_amount', 18, 2)->default(0);
            $table->index(['coupon_id', 'state'], 'subscription_payments_coupon_index');
            if (! $sqlite) {
                $table->foreign('coupon_id')->references('id')->on('coupons')->restrictOnDelete();
            }
        });
    }

    public function down(): void
    {
        if (DB::table('coupons')->exists() || DB::table('usage_logs')->exists() || DB::table('subscription_payments')->whereNotNull('coupon_id')->exists()) {
            throw new RuntimeException('Coupons, redemptions or discounted payments exist. Rolling back would delete the record of discounts that shops were given.');
        }

        $sqlite = DB::connection()->getDriverName() === 'sqlite';
        Schema::table('subscription_payments', function (Blueprint $table) use ($sqlite): void {
            if (! $sqlite) {
                $table->dropForeign(['coupon_id']);
            }
            $table->dropIndex('subscription_payments_coupon_index');
            $table->dropColumn(['coupon_id', 'discount_amount']);
        });
        Schema::dropIfExists('usage_logs');
        Schema::dropIfExists('coupons');
    }
};
