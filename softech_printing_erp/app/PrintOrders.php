<?php

namespace App;

use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Print orders that come through a counter QR set to take them (FR-28-01, FR-28-04, FR-14-06 to FR-14-09). One send is
 * one order: it gets a token number, counted from 1 each Dhaka day for the whole branch, and one print job a file. The
 * printing itself happens in the staff's browser; here is only what was asked for and how far it has got.
 */
final class PrintOrders
{
    public const PAPERS = ['A4', 'A3', 'Legal', '4x6'];

    public const MAX_COPIES = 99;

    public const MAX_PAGES = 5000;

    /** Orders need both the counter QR (M11) and printer management (M14) in the shop's plan. */
    public static function allowed(int $tenantId): bool
    {
        $term = SubscriptionAccess::effective($tenantId);

        return SubscriptionAccess::hasModule($term, 'M11') && SubscriptionAccess::hasModule($term, 'M14');
    }

    /** True when what comes through this counter is a print order, not only files. An auto counter's is one too. */
    public static function takenBy(object $counter): bool
    {
        return in_array($counter->mode, ['print', 'auto'], true) && self::allowed($counter->tenant_id);
    }

    public static function workspace(Request $request): object
    {
        $workspace = FileTransfers::workspace($request);
        abort_unless(self::allowed($workspace->tenant_id), 403);

        return $workspace;
    }

    /** The orders of the selected branch. */
    public static function query(object $workspace): Builder
    {
        return DB::table('queue_tokens')->where('queue_tokens.tenant_id', $workspace->tenant_id)
            ->where('queue_tokens.branch_id', $workspace->branch_id);
    }

    /** Those the shop still works with: today's and yesterday's, whose files may still be there. */
    public static function recent(object $workspace): Builder
    {
        $yesterday = CarbonImmutable::parse(TransferCounter::today())->subDay()->toDateString();

        return self::query($workspace)->where('queue_tokens.service_date', '>=', $yesterday);
    }

    /**
     * Makes the order for one send. Call it inside the transaction that saves the files.
     *
     * @param  list<array{id: int, mime: string}>  $files
     * @param  list<array{colour: bool|int|string, copies: int|string}>  $choices  what the customer chose, file by file
     * @param  ?string  $sender  what TransferCounter::address() says of who sent it
     */
    public static function issue(object $counter, string $name, ?string $mobile, array $files, array $choices = [], ?string $sender = null): void
    {
        // Locked so that two sends at the same moment cannot be given one number.
        DB::table('branches')->where('tenant_id', $counter->tenant_id)->where('id', $counter->branch_id)->lockForUpdate()->first();
        $date = TransferCounter::today();
        // A locking read: an ordinary one could still see the numbers as they were before the lock was waited for.
        $last = DB::table('queue_tokens')->where('tenant_id', $counter->tenant_id)->where('branch_id', $counter->branch_id)
            ->where('service_date', $date)->lockForUpdate()->max('token_no');
        $now = now();
        $order = DB::table('queue_tokens')->insertGetId([
            'tenant_id' => $counter->tenant_id,
            'branch_id' => $counter->branch_id,
            'upload_counter_id' => $counter->id,
            'service_date' => $date,
            'token_no' => (int) $last + 1,
            'customer_name' => $name,
            'customer_mobile' => $mobile,
            'state' => 'new',
            // Printed by a connected PC without anyone pressing anything (PrintAgents).
            'auto' => $counter->mode === 'auto',
            'sender_hash' => $sender === null ? null : hash_hmac('sha256', $sender, (string) config('app.key')),
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        $jobs = [];
        $offered = PrintAgents::printsColour($counter);
        foreach ($files as $index => $file) {
            // Where the customer said nothing, a picture is taken to be wanted in colour, where the shop prints it, and
            // a document in black and white, once each. Staff can change either before printing.
            $colour = (bool) ($choices[$index]['colour'] ?? ($offered && str_starts_with($file['mime'], 'image/')));
            $jobs[] = [
                'tenant_id' => $counter->tenant_id,
                'branch_id' => $counter->branch_id,
                'queue_token_id' => $order,
                'file_id' => $file['id'],
                'copies' => (int) ($choices[$index]['copies'] ?? 1),
                'settings' => json_encode(['colour' => $colour, 'sides' => 1, 'paper' => 'A4', 'range' => null, 'pages' => null], JSON_THROW_ON_ERROR),
                'state' => 'waiting',
                'requested_at' => $now,
            ];
        }
        DB::table('print_jobs')->insert($jobs);
    }

    /**
     * What the customer is shown after a send that made an order; null when it made none.
     *
     * @return array{number: int, files: int, at: string}|null
     */
    public static function ticket(object $inbox, string $batch): ?array
    {
        $order = DB::table('queue_tokens')->join('print_jobs', function (JoinClause $join): void {
            $join->on('print_jobs.queue_token_id', '=', 'queue_tokens.id')->on('print_jobs.tenant_id', '=', 'queue_tokens.tenant_id');
        })->join('files', function (JoinClause $join): void {
            $join->on('files.id', '=', 'print_jobs.file_id')->on('files.tenant_id', '=', 'print_jobs.tenant_id');
        })->where('files.tenant_id', $inbox->tenant_id)->where('files.upload_session_id', $inbox->id)
            ->where('files.metadata->batch', $batch)
            ->groupBy('queue_tokens.id', 'queue_tokens.token_no', 'queue_tokens.created_at')
            ->selectRaw('queue_tokens.token_no, queue_tokens.created_at, count(*) as total')->first();

        return $order === null ? null : [
            'number' => (int) $order->token_no,
            'files' => (int) $order->total,
            'at' => CarbonImmutable::parse($order->created_at)->toIso8601String(),
        ];
    }

    /** Staff have begun to print. */
    public static function start(object $workspace, int $id): void
    {
        self::change($workspace, $id, function (object $order): void {
            self::takeFromAuto($order);
            if ($order->state === 'new') {
                self::setState($order, 'printing');
            }
        });
    }

    /** Staff will print an auto order themselves: no PC takes it any more. */
    public static function take(object $workspace, int $id): void
    {
        self::change($workspace, $id, fn (object $order) => self::takeFromAuto($order));
    }

    /**
     * Staff send what was not printed to the PC again, or hand it to the PC after all. What a PC that has gone quiet
     * still holds goes back too; it is for the person pressing to have looked at the printer first.
     */
    public static function retry(object $workspace, int $id, int $actor): void
    {
        self::change($workspace, $id, function (object $order) use ($workspace, $actor): void {
            if (in_array($order->state, ['done', 'unclaimed'], true)) {
                return;
            }
            $jobs = DB::table('print_jobs')->where('tenant_id', $order->tenant_id)->where('queue_token_id', $order->id)
                ->where(fn (Builder $query): Builder => $query->where('state', 'held')
                    ->orWhere(fn (Builder $lost): Builder => $lost->where('state', 'sending')->whereNotIn('print_agent_id', self::onlineAgents($order))));
            // The reason and the PC stay: a reason says staff have looked, and a late "printed" from that PC counts.
            $jobs->update(['state' => 'waiting']);
            DB::table('queue_tokens')->where('id', $order->id)->update(['auto' => true, 'updated_at' => now()]);
            PrintAgents::refresh($order->tenant_id, $order->id);
            self::audit('print.order_resent', $order->id, $workspace, $actor);
        });
    }

    /**
     * Staff say these files came out of the printer, and how they were printed. The order is ready when every file of
     * it has been printed.
     *
     * @param  list<array{id: int, colour: bool, copies: int, range: ?string, pages: ?int}>  $jobs
     */
    public static function printed(object $workspace, int $id, array $jobs, int $sides, string $paper, int $actor): void
    {
        self::change($workspace, $id, function (object $order) use ($workspace, $jobs, $sides, $paper, $actor): void {
            self::takeFromAuto($order);
            $own = DB::table('print_jobs')->where('tenant_id', $order->tenant_id)->where('queue_token_id', $order->id);
            $ids = (clone $own)->pluck('id')->map(fn (mixed $job): int => (int) $job)->all();
            $now = now();
            foreach ($jobs as $job) {
                abort_unless(in_array((int) $job['id'], $ids, true), 404);
                DB::table('print_jobs')->where('id', $job['id'])->update([
                    'copies' => $job['copies'],
                    'settings' => json_encode([
                        'colour' => (bool) $job['colour'], 'sides' => $sides, 'paper' => $paper,
                        'range' => $job['range'] ?? null, 'pages' => isset($job['pages']) ? (int) $job['pages'] : null,
                    ], JSON_THROW_ON_ERROR),
                    'state' => 'printed',
                    'problem' => null,
                    'completed_at' => $now,
                ]);
            }
            // Printing again after it is ready or handed over changes nothing about where the order stands.
            if (in_array($order->state, ['new', 'printing'], true)) {
                self::setState($order, (clone $own)->where('state', '!=', 'printed')->exists() ? 'printing' : 'ready');
            }
            self::audit('print.order_printed', $order->id, $workspace, $actor);
        });
    }

    /**
     * The customer has been given the prints.
     *
     * @param  bool  $unpaidOk  the person has been told that the money has not all come in, and gives the prints anyway
     *
     * @throws ValidationException when nothing of the order has been sent to a printer, or money is owed and was not asked about
     */
    public static function done(object $workspace, int $id, int $actor, bool $unpaidOk = false): void
    {
        self::change($workspace, $id, function (object $order) use ($workspace, $actor, $unpaidOk): void {
            if ($order->state === 'done') {
                return;
            }
            if ($order->state === 'unclaimed') {
                throw ValidationException::withMessages(['order' => __('orders.closed')]);
            }
            if ($order->state === 'new') {
                throw ValidationException::withMessages(['order' => __('orders.nothing_printed')]);
            }
            $owed = PrintBills::owed($workspace, $order);
            if ($owed !== null && ! $unpaidOk) {
                throw ValidationException::withMessages(['order' => __('orders.unpaid')]);
            }
            // Whatever of it was still to be printed is not wanted any more.
            DB::table('queue_tokens')->where('id', $order->id)->update(['auto' => false]);
            self::setState($order, 'done');
            self::audit('print.order_done', $order->id, $workspace, $actor, $owed === null ? [] : ['owed' => $owed]);
        });
    }

    /**
     * The customer did not come: the order is closed with no bill. What was printed for it was printed for nothing.
     *
     * @throws ValidationException when it has a bill, was handed over, or a PC is printing it
     */
    public static function close(object $workspace, int $id, int $actor): void
    {
        self::change($workspace, $id, function (object $order) use ($workspace, $actor): void {
            if ($order->state === 'unclaimed') {
                return;
            }
            if ($order->state === 'done' || PrintBills::invoice($workspace, $order) !== null) {
                throw ValidationException::withMessages(['order' => __('orders.cannot_close')]);
            }
            self::takeFromAuto($order);
            $now = now();
            DB::table('queue_tokens')->where('id', $order->id)
                ->update(['state' => 'unclaimed', 'auto' => false, 'completed_at' => $now, 'updated_at' => $now]);
            self::audit('print.order_closed', $order->id, $workspace, $actor);
        });
    }

    /** The customer came after all, or it was closed by mistake. */
    public static function reopen(object $workspace, int $id, int $actor): void
    {
        self::change($workspace, $id, function (object $order) use ($workspace, $actor): void {
            if ($order->state !== 'unclaimed') {
                return;
            }
            $states = DB::table('print_jobs')->where('tenant_id', $order->tenant_id)->where('queue_token_id', $order->id)->pluck('state');
            $state = match (true) {
                $states->every(fn (string $job): bool => $job === 'printed') => 'ready',
                $states->contains('printed') => 'printing',
                default => 'new',
            };
            DB::table('queue_tokens')->where('id', $order->id)->update(['state' => $state, 'completed_at' => null, 'updated_at' => now()]);
            self::audit('print.order_reopened', $order->id, $workspace, $actor);
        });
    }

    /**
     * Changes one order of the branch, which no one else can change meanwhile.
     *
     * @param  Closure(object): void  $change
     */
    private static function change(object $workspace, int $id, Closure $change): void
    {
        DB::transaction(function () use ($workspace, $id, $change): void {
            $order = self::query($workspace)->where('queue_tokens.id', $id)->lockForUpdate()->first();
            abort_if($order === null, 404);
            $change($order);
        });
    }

    /** @throws ValidationException while a connected PC is printing it, so that it is not printed twice */
    private static function takeFromAuto(object $order): void
    {
        if (! $order->auto) {
            return;
        }
        $sending = DB::table('print_jobs')->where('tenant_id', $order->tenant_id)->where('queue_token_id', $order->id)->where('state', 'sending');
        if ((clone $sending)->whereIn('print_agent_id', self::onlineAgents($order))->exists()) {
            throw ValidationException::withMessages(['order' => __('orders.with_agent')]);
        }
        $sending->update(['state' => 'held', 'problem' => 'unsure']);
        DB::table('queue_tokens')->where('id', $order->id)->update(['auto' => false, 'updated_at' => now()]);
        $order->auto = false;
    }

    /** The PCs of the order's shop that have been heard from just now. */
    private static function onlineAgents(object $order): Builder
    {
        return DB::table('print_agents')->select('id')->where('tenant_id', $order->tenant_id)->whereNull('revoked_at')
            ->where('last_seen_at', '>', now()->subSeconds(PrintAgents::ONLINE_SECONDS));
    }

    private static function setState(object $order, string $state): void
    {
        $now = now();
        DB::table('queue_tokens')->where('id', $order->id)->update([
            'state' => $state, 'updated_at' => $now, ...($state === 'done' ? ['completed_at' => $now] : []),
        ]);
    }

    /** @param array<string, string> $details more to keep in the audit record */
    private static function audit(string $event, int $id, object $workspace, int $actor, array $details = []): void
    {
        AuditLog::append($event, 'queue_token', $id, $workspace->tenant_id, $actor, ['branch_id' => $workspace->branch_id, ...$details]);
    }
}
