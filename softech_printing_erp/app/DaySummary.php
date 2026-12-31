<?php

namespace App;

use App\Models\User;
use App\Notifications\DaySummaryReady;
use Brick\Math\BigDecimal;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * One day of a shop as its owner wants it at closing time: what was sold, what money came in, what is still owed and
 * what was spent. It is shown on a page and, on the days something happened, mailed to the owners at night (the
 * summary:send command). Each shop gets one for a day. A message that does not go stands in the history, where the
 * platform owner can send it again.
 */
final class DaySummary
{
    public const KIND = 'day_summary';

    private const EVENT = 'shop.day_summary_sent';

    /** The audit entry's subject; its reference is the day as Ymd. */
    private const SUBJECT = 'day_summary';

    /** @return Collection<int, object> the shop's branches that are in use, or only the given one */
    public static function branches(int $tenantId, ?int $only = null): Collection
    {
        return DB::table('branches')->where('tenant_id', $tenantId)
            ->when($only !== null, fn (Builder $query) => $query->where('id', $only), fn (Builder $query) => $query->where('status', 'active'))
            ->orderBy('id')->get(['id', 'name_bn', 'name_en']);
    }

    /**
     * The day for each of the branches and for all of them together. `owed` is what customers owe now, on bills of any
     * day; the other figures are the day's own.
     *
     * @param  iterable<object>  $branches  rows of `branches` with id, name_bn and name_en
     * @return array{
     *     totals: array{bills: int, sales: string, received: string, due: string, expenses: string, owed: string},
     *     methods: list<array{method: string, amount: string}>,
     *     branches: list<array{name_bn: string, name_en: ?string, bills: int, sales: string, received: string, due: string, expenses: string, owed: string}>
     * }
     */
    public static function figures(int $tenantId, iterable $branches, string $date): array
    {
        $money = ['sales', 'received', 'due', 'expenses', 'owed'];
        $totals = ['bills' => 0, ...array_fill_keys($money, BigDecimal::zero()->toScale(2))];
        $methods = [];
        $rows = [];
        foreach ($branches as $branch) {
            $workspace = (object) ['tenant_id' => $tenantId, 'branch_id' => (int) $branch->id];
            $day = SalesReports::daily($workspace, $date, $date);
            $row = [
                'bills' => $day['totals']['invoices'], 'sales' => $day['totals']['sales'], 'received' => $day['totals']['net'],
                'due' => $day['totals']['stillDue'], 'expenses' => self::spent($workspace, $date), 'owed' => SalesReports::dues($workspace)['total'],
            ];
            $rows[] = ['name_bn' => $branch->name_bn, 'name_en' => $branch->name_en, ...$row];
            $totals['bills'] += $row['bills'];
            foreach ($money as $key) {
                $totals[$key] = $totals[$key]->plus($row[$key]);
            }
            foreach ($day['methods'] as $method) {
                $methods[$method['method']] = ($methods[$method['method']] ?? BigDecimal::zero()->toScale(2))->plus($method['net']);
            }
        }

        return [
            'totals' => ['bills' => $totals['bills'], ...array_map(strval(...), array_intersect_key($totals, array_flip($money)))],
            'methods' => array_map(fn (string $method, BigDecimal $amount): array => ['method' => $method, 'amount' => (string) $amount],
                array_keys($methods), array_values($methods)),
            'branches' => $rows,
        ];
    }

    /** @return int how many shops were sent today's summary */
    public static function send(): int
    {
        if (! PlatformOptions::sendsDaySummaries()) {
            return 0;
        }
        // So that "is mail on" is answered from the settings saved on screen.
        Messaging::applyMail();
        $mail = ! MessageLog::mailGoesNowhere();
        $sms = PlatformOptions::sendsDaySummarySms() && Messaging::smsReady();
        // With no way to send, nothing is marked: the summary goes once a way is set up.
        if (! $mail && ! $sms) {
            return 0;
        }

        $date = Cashbook::today();
        $told = 0;
        foreach (self::shopsToTell($date) as $shop) {
            // One shop whose figures cannot be read must not keep the others from theirs.
            rescue(function () use ($shop, $date, $mail, $sms, &$told): void {
                $owners = TenantRoles::activeOwners((int) $shop->id);
                if ($owners->isEmpty()) {
                    return;
                }
                $figures = self::figures((int) $shop->id, self::branches((int) $shop->id), $date);
                foreach ($owners as $owner) {
                    if ($mail) {
                        rescue(fn () => self::mail($owner, $shop, $date, $figures));
                    }
                    if ($sms) {
                        self::text($owner, $shop, $date, $figures);
                    }
                }
                AuditLog::append(self::EVENT, self::SUBJECT, self::reference($date), (int) $shop->id, null, ['date' => $date]);
                $told++;
            });
        }

        return $told;
    }

    /**
     * Sends a summary again, to someone who still owns the shop: the newest day that had been sent by the time of the
     * message that did not go.
     *
     * @return int|null the gateway's response code, {@see BulkSms::SENT} for mail; null when there is nothing to send
     */
    public static function resend(User $owner, int $tenantId, string $channel, string $loggedAt): ?int
    {
        $sentBy = CarbonImmutable::parse($loggedAt, 'UTC')->setTimezone(Cashbook::TIMEZONE)->toDateString();
        $reference = DB::table('audit_logs')->where('tenant_id', $tenantId)->where('subject_type', self::SUBJECT)
            ->where('event_code', self::EVENT)->where('subject_ref', '<=', (string) self::reference($sentBy))->max('subject_ref');
        $shop = DB::table('tenants')->where('id', $tenantId)->first(['id', 'name_bn', 'name_en']);
        if ($reference === null || $shop === null || ! TenantRoles::activeOwners($tenantId)->contains($owner)) {
            return null;
        }
        $date = CarbonImmutable::createFromFormat('Ymd', (string) $reference, Cashbook::TIMEZONE)->toDateString();
        $figures = self::figures($tenantId, self::branches($tenantId), $date);
        if ($channel === MessageLog::SMS) {
            return Messaging::smsReady() ? self::text($owner, $shop, $date, $figures) : null;
        }
        self::mail($owner, $shop, $date, $figures);

        return BulkSms::SENT;
    }

    /**
     * Open shops where something happened on the day, whose plan counts sales, that want the summary and have not had
     * it for this day yet.
     *
     * @return Collection<int, object>
     */
    private static function shopsToTell(string $date): Collection
    {
        $day = CarbonImmutable::parse($date, Cashbook::TIMEZONE)->startOfDay();
        $between = fn (string $column): \Closure => fn (Builder $query) => $query
            ->where($column, '>=', $day->utc()->toDateTimeString())->where($column, '<', $day->addDay()->utc()->toDateTimeString());
        $busy = DB::table('invoices')->where($between('issued_at'))->orWhere($between('voided_at'))->distinct()->pluck('tenant_id')
            ->merge(DB::table('payments')->where($between('paid_at'))->distinct()->pluck('tenant_id'))
            ->merge(DB::table('expenses')->where('state', 'posted')->where('expense_date', $date)->distinct()->pluck('tenant_id'))
            ->unique()->values();

        return DB::table('tenants')->whereIn('id', $busy)->where('status', 'active')->orderBy('id')->get(['id', 'name_bn', 'name_en', 'settings'])
            ->filter(fn (object $shop): bool => (ShopSettings::decode($shop->settings)['summary']['send'] ?? true) !== false
                && SubscriptionAccess::hasModule(SubscriptionAccess::effective((int) $shop->id), 'M13')
                && ! DB::table('audit_logs')->where('tenant_id', $shop->id)->where('subject_type', self::SUBJECT)
                    ->where('subject_ref', (string) self::reference($date))->where('event_code', self::EVENT)->exists())
            ->values();
    }

    private static function spent(object $workspace, string $date): string
    {
        return (string) DB::table('expenses')->where('tenant_id', $workspace->tenant_id)->where('branch_id', $workspace->branch_id)
            ->where('state', 'posted')->where('expense_date', $date)->pluck('amount')
            ->reduce(fn (BigDecimal $sum, mixed $amount): BigDecimal => $sum->plus((string) $amount), BigDecimal::zero()->toScale(2));
    }

    private static function reference(string $date): int
    {
        return (int) str_replace('-', '', $date);
    }

    /** @param array<string, mixed> $figures */
    private static function mail(User $owner, object $shop, string $date, array $figures): void
    {
        MessageLog::mail(self::KIND, $owner->email, (int) $owner->getKey(), (int) $shop->id,
            fn () => $owner->notify(new DaySummaryReady($shop->name_bn, $shop->name_en, $date, $figures)));
    }

    /**
     * Always in Bangla: a masking sender ID takes nothing else.
     *
     * @param  array<string, mixed>  $figures
     */
    private static function text(User $owner, object $shop, string $date, array $figures): ?int
    {
        $mobile = BulkSms::mobile((string) $owner->phone);
        if ($mobile === null) {
            return null;
        }
        $totals = $figures['totals'];

        return BulkSms::send($mobile, trans('day_summary.sms', [
            'date' => CarbonImmutable::parse($date)->format('d-m-Y'),
            'sales' => Money::taka($totals['sales'], 'bn'), 'received' => Money::taka($totals['received'], 'bn'),
            'due' => Money::taka($totals['due'], 'bn'),
        ], 'bn'), self::KIND, (int) $owner->getKey(), (int) $shop->id);
    }
}
