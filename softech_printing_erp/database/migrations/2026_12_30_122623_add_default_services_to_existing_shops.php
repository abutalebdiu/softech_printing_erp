<?php

use App\AuditLog;
use App\ShopDefaults;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Shops already open (or suspended) get the same categories and services a new shop starts with; a pending shop
     * gets them when it is approved. Only what is missing is added. Nothing is taken back on the way down, because a
     * shop may have billed with these since.
     */
    public function up(): void
    {
        $shops = DB::table('tenants')->whereNotIn('status', ['pending', 'archived'])->orderBy('id')->pluck('id');
        foreach ($shops as $shop) {
            DB::transaction(function () use ($shop): void {
                $added = ShopDefaults::addCatalog($shop);
                if (array_sum($added) > 0) {
                    AuditLog::append('shop.default_services_added', 'tenant', $shop, $shop, null, $added);
                }
            });
        }
    }

    public function down(): void {}
};
