<?php

namespace App;

use App\Models\User;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * The permanent QR of a branch's counters (FR-11-01): each is one printed address that takes files together with that
 * counter's code of the day from the shop's screen. The address is open to anyone who has seen the printout, so every
 * limit here assumes a stranger.
 */
final class TransferCounter
{
    public const TIMEZONE = 'Asia/Dhaka';

    /** The counter QRs one branch may have, the switched-off ones included. */
    /** The most pages a counter may let an auto order have without a person. */
    public const MAX_AUTO_PAGES = 500;

    public const MAX_COUNTERS = 10;

    /** The files one counter QR takes in a Dhaka day. */
    public const DAILY_FILES = 150;

    /** The most of those that one sender may use, so that one phone cannot use up the day. */
    public const DAILY_FILES_PER_ADDRESS = 60;

    /** Wrong codes one sender may try: in 15 minutes, and in a day. */
    public const ADDRESS_WRONG = [8, 20];

    /** Wrong codes everyone together may try on one code: in 15 minutes, and in a day. A new code starts again. */
    public const CODE_WRONG = [20, 60];

    /**
     * How often a day a counter gets a new code by itself when wrong tries have used the last one up, so that a stranger
     * cannot keep the shop closed. Each new code is another CODE_WRONG of guesses, so after these it stays closed.
     */
    public const NEW_CODES_A_DAY = 5;

    public const NAME_LENGTH = 40;

    private const SHORT_SECONDS = 900;

    private const DAY_SECONDS = 86_400;

    /** @return Collection<int, object> the branch's counters, the oldest first */
    public static function all(object $workspace): Collection
    {
        return self::query($workspace)->orderBy('id')->get();
    }

    /** A counter of this branch; null for one of another branch or shop. */
    public static function find(object $workspace, int $id): ?object
    {
        return self::query($workspace)->where('id', $id)->first();
    }

    /** Owners and managers decide whether there is a counter QR; operators only use it. */
    public static function canManage(User $user, int $tenantId): bool
    {
        return TenantRoles::assignments($tenantId, $user->getMorphClass())->where('model_has_roles.model_id', $user->getKey())
            ->whereIn('roles.name', [TenantRoles::OWNER, 'manager'])->exists();
    }

    /** Makes a counter QR with a name no other counter of the branch has. */
    public static function create(object $workspace, string $name, int $actor): void
    {
        self::locked($workspace, function () use ($workspace, $name, $actor): void {
            if (self::query($workspace)->count() >= self::MAX_COUNTERS) {
                throw ValidationException::withMessages(['name' => __('transfer.counter_limit', ['limit' => self::MAX_COUNTERS])]);
            }
            self::requireFreeName($workspace, $name);
            $now = now();
            $id = DB::table('upload_counters')->insertGetId([
                ...self::newToken(),
                'tenant_id' => $workspace->tenant_id,
                'branch_id' => $workspace->branch_id,
                'name' => $name,
                'code_version' => 1,
                'state' => 'active',
                'created_at' => $now,
                'updated_at' => $now,
            ]);
            self::audit('transfer.counter_created', $id, $workspace, $actor);
        });
    }

    public static function rename(object $workspace, int $id, string $name, int $actor): void
    {
        self::change($workspace, $id, function (object $counter) use ($workspace, $name, $actor): void {
            if ($counter->name === $name) {
                return;
            }
            self::requireFreeName($workspace, $name, $counter->id);
            DB::table('upload_counters')->where('id', $counter->id)->update(['name' => $name, 'updated_at' => now()]);
            self::audit('transfer.counter_renamed', $counter->id, $workspace, $actor);
        });
    }

    /** A new address and QR. The old printout stops working at once. */
    public static function replace(object $workspace, int $id, int $actor): void
    {
        self::change($workspace, $id, function (object $counter) use ($workspace, $actor): void {
            DB::table('upload_counters')->where('id', $counter->id)->update([
                ...self::newToken(),
                'code_version' => $counter->code_version + 1,
                'state' => 'active',
                'updated_at' => now(),
            ]);
            self::audit('transfer.counter_replaced', $counter->id, $workspace, $actor);
        });
    }

    public static function setActive(object $workspace, int $id, bool $active, int $actor): void
    {
        self::change($workspace, $id, function (object $counter) use ($workspace, $active, $actor): void {
            $state = $active ? 'active' : 'off';
            if ($counter->state === $state) {
                return;
            }
            DB::table('upload_counters')->where('id', $counter->id)->update(['state' => $state, 'updated_at' => now()]);
            self::audit($active ? 'transfer.counter_on' : 'transfer.counter_off', $counter->id, $workspace, $actor);
        });
    }

    /** Whether a counter only takes files or takes print orders, which the shop's plan must include. */
    public static function setMode(object $workspace, int $id, string $mode, ?int $autoMaxPages, int $actor): void
    {
        if ($mode !== 'file' && ! PrintOrders::allowed($workspace->tenant_id)) {
            throw ValidationException::withMessages(['mode' => __('orders.mode_unavailable')]);
        }
        self::change($workspace, $id, function (object $counter) use ($workspace, $mode, $autoMaxPages, $actor): void {
            $pages = $autoMaxPages ?? (int) $counter->auto_max_pages;
            if ($counter->mode === $mode && $pages === (int) $counter->auto_max_pages) {
                return;
            }
            DB::table('upload_counters')->where('id', $counter->id)
                ->update(['mode' => $mode, 'auto_max_pages' => $pages, 'updated_at' => now()]);
            self::audit('transfer.counter_mode_changed', $counter->id, $workspace, $actor);
        });
    }

    public static function changeCode(object $workspace, int $id, int $actor): void
    {
        self::change($workspace, $id, function (object $counter) use ($workspace, $actor): void {
            DB::table('upload_counters')->where('id', $counter->id)
                ->update(['code_version' => self::nextCodeVersion($counter), 'updated_at' => now()]);
            self::audit('transfer.counter_code_changed', $counter->id, $workspace, $actor);
        });
    }

    /** How many times today the counter's code was changed because of wrong tries. */
    public static function renewedToday(object $counter): int
    {
        return (int) RateLimiter::attempts(self::renewalKey($counter));
    }

    /**
     * Today's code. It is worked out from the application key, the counter, the Dhaka date and how often it has been
     * changed, so it is new each day without a job having to run and is never stored.
     */
    public static function code(object $counter): string
    {
        $digest = hash_hmac('sha256', implode('|', [
            'counter-code', $counter->id, $counter->token_hash, self::today(), $counter->code_version,
        ]), (string) config('app.key'));

        return str_pad((string) (hexdec(substr($digest, 0, 12)) % (10 ** FileTransfers::PIN_DIGITS)), FileTransfers::PIN_DIGITS, '0', STR_PAD_LEFT);
    }

    public static function today(): string
    {
        return now(self::TIMEZONE)->toDateString();
    }

    /** The printed address, on the host the staff are using. Null when it can no longer be read back. */
    public static function url(object $counter): ?string
    {
        try {
            return route('transfer.public.counter.show', Crypt::decryptString($counter->token_encrypted));
        } catch (DecryptException) {
            return null;
        }
    }

    /** True for an address that only the computer showing it can open. */
    public static function localOnly(string $host): bool
    {
        $host = strtolower(trim($host, '[]'));

        return $host === 'localhost' || str_ends_with($host, '.localhost') || $host === '::1' || $host === '0.0.0.0'
            || (str_starts_with($host, '127.') && filter_var($host, FILTER_VALIDATE_IP) !== false);
    }

    /** The counter a customer may send to now; null when it is replaced or off, or the shop or plan is not active. */
    public static function intake(string $token): ?object
    {
        $counter = DB::table('upload_counters')->join('branches', function (JoinClause $join): void {
            $join->on('branches.id', '=', 'upload_counters.branch_id')->on('branches.tenant_id', '=', 'upload_counters.tenant_id');
        })->join('tenants', 'tenants.id', '=', 'upload_counters.tenant_id')
            ->where('upload_counters.token_hash', hash('sha256', $token))
            ->where('upload_counters.state', 'active')
            ->where('tenants.status', 'active')->where('branches.status', 'active')->whereNull('branches.archived_at')
            ->first(['upload_counters.*', 'tenants.name_bn', 'tenants.name_en', 'branches.name_bn as branch_bn', 'branches.name_en as branch_en']);

        return $counter !== null && SubscriptionAccess::hasModule(SubscriptionAccess::effective($counter->tenant_id), 'M11')
            ? $counter
            : null;
    }

    public static function receivedToday(object $counter): int
    {
        $inbox = self::inbox($counter, self::today());

        return $inbox === null ? 0 : FileTransfers::received($inbox)->count();
    }

    /** The upload session that holds what comes through the counter today, made on the first upload of the day. */
    public static function openInbox(object $counter): object
    {
        $date = self::today();
        $now = now();
        DB::table('upload_sessions')->insertOrIgnore([
            'tenant_id' => $counter->tenant_id,
            'branch_id' => $counter->branch_id,
            'upload_counter_id' => $counter->id,
            'counter_date' => $date,
            // No link and no PIN lead here: the address is thrown away and nothing matches a dash.
            'token_hash' => hash('sha256', Str::random(48)),
            'pin_hash' => '-',
            // Kept an hour past midnight, so that an upload begun just before it can still be saved.
            'expires_at' => CarbonImmutable::parse($date, self::TIMEZONE)->addDay()->addHour()->utc(),
            'max_files' => self::DAILY_FILES,
            'state' => 'counter',
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        $inbox = self::inbox($counter, $date);
        abort_if($inbox === null, 503);

        return $inbox;
    }

    /**
     * Refuses a wrong code, and any code at all once the sender or today's code has had too many wrong ones. Each try
     * is counted before the code is looked at, so requests made at the same moment cannot slip past a limit, and is
     * given back when the code is right.
     *
     * @throws ValidationException
     */
    public static function checkCode(object $counter, string $address, string $code): void
    {
        $counted = [];
        foreach (self::wrongLimits($counter, $address) as [$key, $limit, $seconds]) {
            if (RateLimiter::hit($key, $seconds) > $limit) {
                // A refused try must not use up the other limits: a blocked sender would otherwise block the shop.
                self::giveBack($counted);
                throw ValidationException::withMessages(['upload_code' => __('transfer.code_locked')]);
            }
            $counted[] = [$key, $seconds];
        }
        if (! hash_equals(self::code($counter), $code)) {
            self::renewWhenUsedUp($counter);
            throw ValidationException::withMessages(['upload_code' => __('transfer.wrong_code')]);
        }
        self::giveBack($counted);
    }

    /** True when today's code has had so many wrong tries that nobody can use it for now. */
    public static function paused(object $counter): bool
    {
        foreach (self::codeLimits($counter) as [$key, $limit]) {
            if (RateLimiter::tooManyAttempts($key, $limit)) {
                return true;
            }
        }

        return false;
    }

    /** What the limits count as one sender: the address, or for IPv6 its /64, which one connection has to itself. */
    public static function address(Request $request): string
    {
        $ip = (string) $request->ip();
        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) === false || str_contains($ip, '.')) {
            return $ip;
        }

        return bin2hex(substr((string) inet_pton($ip), 0, 8));
    }

    /**
     * Saves $count files out of the sender's share of the day. Files that end up not saved are not counted.
     *
     * @param  Closure(): void  $save
     */
    public static function withinShare(object $counter, string $address, int $count, Closure $save): void
    {
        $key = 'counter-files:'.$counter->id.':'.self::today().':'.$address;
        if (RateLimiter::increment($key, self::DAY_SECONDS, $count) > self::DAILY_FILES_PER_ADDRESS) {
            RateLimiter::decrement($key, self::DAY_SECONDS, $count);
            throw ValidationException::withMessages(['documents' => __('transfer.counter_full')]);
        }
        try {
            $save();
        } catch (Throwable $exception) {
            RateLimiter::decrement($key, self::DAY_SECONDS, $count);
            throw $exception;
        }
    }

    /** The customer's name as staff will see it: one line without invisible control characters. */
    public static function cleanName(string $name): string
    {
        // The two joiners stay: Bangla words need them.
        $name = preg_replace('/(?![\x{200C}\x{200D}])\p{C}/u', ' ', $name) ?? '';

        return trim(preg_replace('/\s+/u', ' ', $name) ?? '');
    }

    /** @return array<string, mixed> what the studio page shows about the branch's counter QR */
    public static function panel(Request $request, object $workspace): array
    {
        $counters = self::all($workspace);
        // Today's files of every counter in one query; none is made for a branch without a counter.
        $received = $counters->isEmpty() ? collect() : DB::table('files')->join('upload_sessions', function (JoinClause $join): void {
            $join->on('upload_sessions.id', '=', 'files.upload_session_id')->on('upload_sessions.tenant_id', '=', 'files.tenant_id');
        })->where('upload_sessions.tenant_id', $workspace->tenant_id)->where('upload_sessions.branch_id', $workspace->branch_id)
            ->where('upload_sessions.counter_date', self::today())->groupBy('upload_sessions.upload_counter_id')
            ->selectRaw('upload_sessions.upload_counter_id as counter_id, count(*) as total')->pluck('total', 'counter_id');

        $orders = PrintOrders::allowed($workspace->tenant_id);

        return [
            'canManage' => self::canManage($request->user(), $workspace->tenant_id),
            'ordersUrl' => $orders ? route('orders.index') : null,
            // Without a connected PC an auto counter's orders only wait.
            'hasAgent' => $orders && $counters->contains('mode', 'auto') && PrintAgents::query($workspace)->whereNotNull('token_hash')->exists(),
            'localOnly' => self::localOnly($request->getHost()),
            'dailyLimit' => self::DAILY_FILES,
            'maxCounters' => self::MAX_COUNTERS,
            'suggestedName' => self::suggestedName($counters),
            'createUrl' => route('transfer.counters.store'),
            'list' => $counters->map(function (object $counter) use ($received, $orders): array {
                $on = $counter->state === 'active';

                return [
                    'id' => (int) $counter->id,
                    'name' => $counter->name,
                    'state' => $on ? 'on' : 'off',
                    'url' => $on ? self::url($counter) : null,
                    'code' => $on ? self::code($counter) : null,
                    'paused' => $on && self::paused($counter),
                    'renewed' => $on ? self::renewedToday($counter) : 0,
                    'received' => (int) ($received[$counter->id] ?? 0),
                    // A counter left on print orders by a shop whose plan no longer has them only takes files.
                    'mode' => $orders ? $counter->mode : 'file',
                    'autoMaxPages' => (int) $counter->auto_max_pages,
                    'modeUrl' => route('transfer.counters.mode', $counter->id),
                    'filterUrl' => route('transfer.studio', ['counter' => $counter->id]),
                    'renameUrl' => route('transfer.counters.rename', $counter->id),
                    'replaceUrl' => route('transfer.counters.replace', $counter->id),
                    'stateUrl' => route('transfer.counters.state', $counter->id),
                    'codeUrl' => route('transfer.counters.code', $counter->id),
                    'posterUrl' => route('transfer.counters.poster', $counter->id),
                ];
            })->all(),
        ];
    }

    private static function renewWhenUsedUp(object $counter): void
    {
        if (! self::paused($counter) || self::renewedToday($counter) >= self::NEW_CODES_A_DAY) {
            return;
        }
        // Of the requests that saw the code used up at once, only the one that moves the version on does anything.
        $changed = DB::table('upload_counters')->where('id', $counter->id)->where('code_version', $counter->code_version)
            ->update(['code_version' => self::nextCodeVersion($counter), 'updated_at' => now()]);
        if ($changed === 1) {
            RateLimiter::hit(self::renewalKey($counter), self::DAY_SECONDS);
            AuditLog::append('transfer.counter_code_renewed', 'upload_counter', $counter->id, $counter->tenant_id, null, ['branch_id' => $counter->branch_id]);
        }
    }

    private static function renewalKey(object $counter): string
    {
        return 'counter-renewed:'.$counter->id.':'.self::today();
    }

    /** The next version whose code differs from the present one. */
    private static function nextCodeVersion(object $counter): int
    {
        $next = clone $counter;
        do {
            $next->code_version++;
        } while (self::code($next) === self::code($counter));

        return $next->code_version;
    }

    private static function query(object $workspace): Builder
    {
        return DB::table('upload_counters')->where('tenant_id', $workspace->tenant_id)->where('branch_id', $workspace->branch_id);
    }

    /** @throws ValidationException */
    private static function requireFreeName(object $workspace, string $name, ?int $except = null): void
    {
        if (self::query($workspace)->where('name', $name)->when($except !== null, fn (Builder $query) => $query->where('id', '!=', $except))->exists()) {
            throw ValidationException::withMessages(['name' => __('transfer.counter_name_taken')]);
        }
    }

    /**
     * The name offered for the next counter: "Counter 2" and so on, in the staff's language.
     *
     * @param  Collection<int, object>  $counters
     */
    private static function suggestedName(Collection $counters): string
    {
        $number = $counters->count();
        do {
            $digits = (string) ++$number;
            if (app()->getLocale() === 'bn') {
                $digits = strtr($digits, ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯']);
            }
            $name = __('transfer.counter_default', ['number' => $digits]);
        } while ($counters->contains('name', $name));

        return $name;
    }

    private static function inbox(object $counter, string $date): ?object
    {
        return FileTransfers::sessions($counter)->where('upload_counter_id', $counter->id)->where('counter_date', $date)->first();
    }

    /** @return list<array{string, int, int}> key, limit and seconds; the sender's own limits come first */
    private static function wrongLimits(object $counter, string $address): array
    {
        $own = 'counter-wrong:'.$counter->id.':'.$address;

        return [
            [$own.':short', self::ADDRESS_WRONG[0], self::SHORT_SECONDS],
            [$own.':day', self::ADDRESS_WRONG[1], self::DAY_SECONDS],
            ...self::codeLimits($counter),
        ];
    }

    /** @return list<array{string, int, int}> */
    private static function codeLimits(object $counter): array
    {
        $shared = 'counter-code:'.$counter->id.':'.self::today().':'.$counter->code_version;

        return [
            [$shared.':short', self::CODE_WRONG[0], self::SHORT_SECONDS],
            [$shared.':day', self::CODE_WRONG[1], self::DAY_SECONDS],
        ];
    }

    /** @param list<array{string, int}> $counted */
    private static function giveBack(array $counted): void
    {
        foreach ($counted as [$key, $seconds]) {
            RateLimiter::decrement($key, $seconds);
        }
    }

    /** @return array{token_hash: string, token_encrypted: string} */
    private static function newToken(): array
    {
        $token = Str::random(48);

        return ['token_hash' => hash('sha256', $token), 'token_encrypted' => Crypt::encryptString($token)];
    }

    /**
     * Changes one counter of the branch.
     *
     * @param  Closure(object): void  $change
     */
    private static function change(object $workspace, int $id, Closure $change): void
    {
        self::locked($workspace, function () use ($workspace, $id, $change): void {
            $counter = self::find($workspace, $id);
            abort_if($counter === null, 404);
            $change($counter);
        });
    }

    /** @param Closure(): void $work */
    private static function locked(object $workspace, Closure $work): void
    {
        DB::transaction(function () use ($workspace, $work): void {
            // The branch row is locked, so that two people cannot take one name or pass the limit at the same moment.
            DB::table('branches')->where('tenant_id', $workspace->tenant_id)->where('id', $workspace->branch_id)->lockForUpdate()->first();
            $work();
        });
    }

    private static function audit(string $event, int $id, object $workspace, int $actor): void
    {
        AuditLog::append($event, 'upload_counter', $id, $workspace->tenant_id, $actor, ['branch_id' => $workspace->branch_id]);
    }
}
