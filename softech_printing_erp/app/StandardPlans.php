<?php

namespace App;

use Illuminate\Support\Facades\DB;

/**
 * The two packages the platform sells: a 14-day free trial and a monthly premium. Both carry every module that is
 * built, so they differ only in price and length. The voter slip work is not part of either; it is asked for on its
 * own (App\VoterSlipRequests).
 */
final class StandardPlans
{
    public const TRIAL = 'trial-14';

    public const PREMIUM = 'premium-monthly';

    /**
     * Puts the two packages on sale and takes every other published plan off it. Shops already on a retired plan keep
     * the terms they bought, because each subscription holds its own copy of them.
     */
    public static function publish(): void
    {
        DB::transaction(function (): void {
            $now = now();
            DB::table('plans')->where('status', 'active')->whereNotIn('code', [self::TRIAL, self::PREMIUM])
                ->update(['status' => 'retired', 'updated_at' => $now]);

            foreach (self::definitions() as $code => $plan) {
                if (DB::table('plans')->where('code', $code)->exists()) {
                    continue;
                }
                $planId = DB::table('plans')->insertGetId([
                    'code' => $code, ...$plan,
                    'branch_limit' => PlanCatalog::UNLIMITED,
                    'staff_limit' => PlanCatalog::UNLIMITED,
                    'storage_bytes' => PlanCatalog::UNLIMITED * 1048576,
                    'status' => 'active', 'created_at' => $now, 'updated_at' => $now,
                ]);
                DB::table('plan_modules')->insert(array_map(fn (string $module): array => [
                    'plan_id' => $planId, 'module_code' => $module, 'created_at' => $now, 'updated_at' => $now,
                ], PlanCatalog::AVAILABLE));
                AuditLog::append('plan.published', 'plan', $planId, null, null, ['code' => $code, 'modules' => PlanCatalog::AVAILABLE]);
            }
        });
    }

    /** @return array<string, array{name_bn: string, name_en: string, price: string, term_days: int, trial_days: int}> */
    private static function definitions(): array
    {
        return [
            self::TRIAL => ['name_bn' => 'ট্রায়াল', 'name_en' => 'Trial', 'price' => '0.00', 'term_days' => 14, 'trial_days' => 14],
            self::PREMIUM => ['name_bn' => 'প্রিমিয়াম', 'name_en' => 'Premium', 'price' => '299.00', 'term_days' => 30, 'trial_days' => 0],
        ];
    }
}
