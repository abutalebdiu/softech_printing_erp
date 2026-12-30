<?php

namespace App;

use Brick\Math\BigDecimal;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

final class PlatformDashboard
{
    private const ENDING_SOON_DAYS = 7;

    /** @return array{statuses: array<string, int>, registeredRecently: int} */
    public static function shops(): array
    {
        $counts = DB::table('tenants')->groupBy('status')->selectRaw('status, COUNT(*) as total')->pluck('total', 'status');

        return [
            'statuses' => collect(ShopLifecycle::STATUSES)
                ->mapWithKeys(fn (string $status): array => [$status => (int) ($counts[$status] ?? 0)])->all(),
            'registeredRecently' => DB::table('tenants')->where('created_at', '>=', now()->subDays(30))->count(),
        ];
    }

    /** Shops that have asked for something the platform owner has not answered yet. */
    public static function requests(): int
    {
        return PlatformRequests::waiting()->count();
    }

    /** @return array{waiting: int, urgent: int, answered: int} */
    public static function support(): array
    {
        $counts = DB::table('support_tickets')->where('state', '!=', 'closed')->groupBy('state', 'priority')->selectRaw('state, priority, COUNT(*) as total')->get();

        return [
            'waiting' => (int) $counts->where('state', 'open')->sum('total'),
            'urgent' => (int) $counts->where('state', 'open')->where('priority', 'urgent')->sum('total'),
            'answered' => (int) $counts->where('state', 'answered')->sum('total'),
        ];
    }

    /** @return Collection<int, object> */
    public static function recentShopEvents(): Collection
    {
        return DB::table('audit_logs')->join('tenants', 'tenants.id', '=', 'audit_logs.tenant_id')
            ->where('audit_logs.subject_type', 'tenant')
            ->whereIn('audit_logs.event_code', ShopLifecycle::EVENTS)
            ->orderByDesc('audit_logs.id')
            ->limit(10)
            ->get([
                'audit_logs.id', 'audit_logs.event_code as event', 'audit_logs.created_at as at',
                'tenants.slug', 'tenants.name_bn', 'tenants.name_en',
            ]);
    }

    /** @return array{activePlans: int, onTrial: int, paid: int, endingSoon: int} */
    public static function subscriptions(): array
    {
        $live = fn (): Builder => SubscriptionAccess::current()
            ->whereIn('tenant_id', DB::table('tenants')->where('status', 'active')->select('id'));

        return [
            'activePlans' => DB::table('plans')->where('status', 'active')->count(),
            'onTrial' => $live()->where('state', 'trial')->distinct()->count('tenant_id'),
            'paid' => $live()->whereIn('state', ['active', 'grace'])->distinct()->count('tenant_id'),
            'endingSoon' => $live()->where('ends_at', '<=', now()->addDays(self::ENDING_SOON_DAYS))
                ->whereNotIn('tenant_id', DB::table('subscriptions')->where('state', 'active')
                    ->where('starts_at', '>', now())->select('tenant_id'))
                ->distinct()->count('tenant_id'),
        ];
    }

    /** @return array{pending: int, collectedThisMonth: string} */
    public static function billing(): array
    {
        $monthStart = CarbonImmutable::now(Cashbook::TIMEZONE)->startOfMonth()->utc();
        $paid = DB::table('subscription_payments')->where('state', 'paid')->where('currency', 'BDT')
            ->where('paid_at', '>=', $monthStart);

        // SQLite may coerce decimal text to floats, so accumulate the original amounts.
        $collected = DB::connection()->getDriverName() === 'sqlite'
            ? $paid->select('amount')->cursor()->reduce(
                fn (BigDecimal $sum, object $payment): BigDecimal => $sum->plus((string) $payment->amount),
                BigDecimal::zero(),
            )
            : BigDecimal::of((string) ($paid->sum('amount') ?: '0'));

        return [
            'pending' => DB::table('subscription_payments')->where('state', 'pending')->count(),
            'collectedThisMonth' => (string) $collected->toScale(2),
        ];
    }
}
