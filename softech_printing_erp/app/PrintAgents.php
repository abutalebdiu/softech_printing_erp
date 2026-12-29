<?php

namespace App;

use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * The PCs that print a branch's auto orders by themselves (FR-14-10, FR-14-13). A manager connects a PC with a code
 * shown once; from then on the PC is known by a token of its own, of which only the hash is kept. It asks for work,
 * takes one whole order at a time and says what became of each file. Nothing is printed twice by itself: a file whose
 * fate is not known waits for a person.
 */
final class PrintAgents
{
    public const CODE_MINUTES = 15;

    public const CODE_LENGTH = 8;

    /** A PC that has not been heard from for this long is taken to be switched off. It asks every few seconds. */
    public const ONLINE_SECONDS = 60;

    public const MAX_AGENTS = 5;

    /**
     * How many times its counter's limit for one order the PCs print by themselves for one sender in a day. Nothing is
     * paid before auto printing, so beyond this a person looks first.
     */
    public const SENDER_DAY_ORDERS = 3;

    /** An order no PC has taken in this long is no longer printed by itself: the customer may have gone. */
    public const AUTO_WAIT_HOURS = 2;

    /** Why a file was not printed, as a PC may say it. */
    public const PROBLEMS = [
        'too_many_pages', 'no_colour', 'no_printer', 'no_paper', 'no_duplex',
        'unreadable', 'bad_pages', 'threat', 'not_scanned', 'failed', 'unsure', 'not_downloaded',
    ];

    /** No letters or digits that are read for one another when a code is typed from a screen. */
    private const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    /** The connected PCs of the branch, and those still waiting to be connected. */
    public static function query(object $workspace): Builder
    {
        return DB::table('print_agents')->where('print_agents.tenant_id', $workspace->tenant_id)
            ->where('print_agents.branch_id', $workspace->branch_id)->whereNull('print_agents.revoked_at');
    }

    /**
     * Whether a customer at this counter can be offered colour. At an auto counter the connected PCs do the printing, so
     * there is none when no PC has a colour printer chosen. Without a PC, and at any other counter, staff choose the
     * printer themselves and nothing is known here.
     */
    public static function printsColour(object $counter): bool
    {
        if ($counter->mode !== 'auto') {
            return true;
        }
        $agents = self::query($counter)->whereNotNull('token_hash')->get(['printers']);

        return $agents->isEmpty() || $agents->contains(fn (object $agent): bool => self::printers($agent)['colour'] !== null);
    }

    /** A file the web app offers from public/downloads, with its time so that a new build is not taken from a cache. */
    private static function download(string $name): ?string
    {
        $path = public_path('downloads/'.$name);

        return is_file($path) ? asset('downloads/'.$name).'?v='.filemtime($path) : null;
    }

    public static function online(?string $lastSeen): bool
    {
        return $lastSeen !== null && CarbonImmutable::parse($lastSeen)->isAfter(now()->subSeconds(self::ONLINE_SECONDS));
    }

    /**
     * What the print-order page shows about the PCs. A new code comes with the answer to the press that made it, once.
     *
     * @return array<string, mixed>
     */
    public static function panel(Request $request, object $workspace): array
    {
        $agents = self::query($workspace)->orderBy('id')->get();
        $code = $request->session()->get('print.agent_code');

        return [
            'canManage' => TransferCounter::canManage($request->user(), $workspace->tenant_id),
            'serverUrl' => url('/'),
            'downloadUrl' => self::download('PrintAgent.exe'),
            'guideUrl' => self::download('print-agent-setup-bn.pdf'),
            'createUrl' => route('orders.agents.store'),
            'pauseUrl' => route('orders.agents.pause'),
            'maxAgents' => self::MAX_AGENTS,
            'code' => is_array($code) && $code['branch'] === $workspace->branch_id ? $code : null,
            'list' => $agents->map(function (object $agent): array {
                $printers = self::printers($agent);

                return [
                    'id' => (int) $agent->id,
                    'name' => $agent->name,
                    'connected' => $agent->token_hash !== null,
                    'online' => $agent->token_hash !== null && self::online($agent->last_seen_at),
                    'paused' => (bool) $agent->paused,
                    'mono' => $printers['mono'],
                    'colour' => $printers['colour'],
                    'codeUrl' => route('orders.agents.code', $agent->id),
                    'revokeUrl' => route('orders.agents.revoke', $agent->id),
                ];
            })->all(),
        ];
    }

    /**
     * Adds a PC and gives the code that connects it.
     *
     * @return array{id: int, branch: int, name: string, code: string, expiresAt: string}
     *
     * @throws ValidationException when the branch has as many PCs as it may
     */
    public static function connect(object $workspace, string $name, int $actor): array
    {
        return DB::transaction(function () use ($workspace, $name, $actor): array {
            self::lockBranch($workspace);
            if (self::query($workspace)->count() >= self::MAX_AGENTS) {
                throw ValidationException::withMessages(['name' => __('orders.agent_limit', ['max' => self::MAX_AGENTS])]);
            }
            $now = now();
            $id = DB::table('print_agents')->insertGetId([
                'tenant_id' => $workspace->tenant_id,
                'branch_id' => $workspace->branch_id,
                'name' => $name,
                // A PC added while the shop has stopped printing is stopped too.
                'paused' => self::query($workspace)->where('paused', true)->exists(),
                'created_by' => $actor,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
            self::audit('print.agent_added', $id, $workspace, $actor);

            return ['id' => $id, 'branch' => $workspace->branch_id, 'name' => $name, ...self::newCode($id)];
        });
    }

    /**
     * A new code for a PC that is to be connected again. Whatever was connected under this name stops at once.
     *
     * @return array{id: int, branch: int, name: string, code: string, expiresAt: string}
     */
    public static function renewCode(object $workspace, int $id, int $actor): array
    {
        return DB::transaction(function () use ($workspace, $id, $actor): array {
            self::lockBranch($workspace);
            $agent = self::query($workspace)->where('id', $id)->lockForUpdate()->first();
            abort_if($agent === null, 404);
            self::abandon($agent);
            self::audit('print.agent_code_renewed', $id, $workspace, $actor);

            return ['id' => $id, 'branch' => $workspace->branch_id, 'name' => $agent->name, ...self::newCode($id)];
        });
    }

    /** The PC is no longer the shop's: its token stops working and what it had not finished waits for a person. */
    public static function revoke(object $workspace, int $id, int $actor): void
    {
        DB::transaction(function () use ($workspace, $id, $actor): void {
            self::lockBranch($workspace);
            $agent = self::query($workspace)->where('id', $id)->lockForUpdate()->first();
            abort_if($agent === null, 404);
            self::abandon($agent);
            DB::table('print_agents')->where('id', $id)->update([
                'revoked_at' => now(), 'token_hash' => null, 'pair_code_hash' => null, 'pair_expires_at' => null, 'updated_at' => now(),
            ]);
            self::audit('print.agent_revoked', $id, $workspace, $actor);
        });
    }

    /** Stops, or starts again, every PC of the branch. */
    public static function pause(object $workspace, bool $paused, int $actor): void
    {
        self::query($workspace)->update(['paused' => $paused, 'updated_at' => now()]);
        AuditLog::append(
            $paused ? 'print.agents_paused' : 'print.agents_resumed', 'branch', $workspace->branch_id,
            $workspace->tenant_id, $actor, ['branch_id' => $workspace->branch_id],
        );
    }

    /**
     * Connects the PC that was given the code; null when the code is wrong, used or old.
     *
     * @param  array{all: list<string>, mono: ?string, colour: ?string}  $printers
     * @return array{token: string, name: string, shop: string, branch: string}|null
     */
    public static function pair(string $code, array $printers): ?array
    {
        $hash = hash('sha256', strtoupper((string) preg_replace('/[^A-Za-z0-9]/', '', $code)));

        return DB::transaction(function () use ($hash, $printers): ?array {
            $waiting = DB::table('print_agents')->where('pair_code_hash', $hash)->where('pair_expires_at', '>', now())
                ->whereNull('revoked_at')->lockForUpdate()->first();
            if ($waiting === null) {
                return null;
            }
            $token = Str::random(48);
            DB::table('print_agents')->where('id', $waiting->id)->update([
                'token_hash' => hash('sha256', $token),
                'pair_code_hash' => null,
                'pair_expires_at' => null,
                'printers' => json_encode($printers, JSON_THROW_ON_ERROR),
                'last_seen_at' => now(),
                'updated_at' => now(),
            ]);
            $agent = self::byToken($token);
            if ($agent === null) {
                // The shop is closed or its plan has no print orders: nothing is connected and the code stays good.
                DB::table('print_agents')->where('id', $waiting->id)->update([
                    'token_hash' => null, 'pair_code_hash' => $hash, 'pair_expires_at' => $waiting->pair_expires_at,
                ]);

                return null;
            }
            AuditLog::append('print.agent_connected', 'print_agent', $agent->id, $agent->tenant_id, null, ['branch_id' => $agent->branch_id]);

            return ['token' => $token, 'name' => $agent->name, 'shop' => $agent->shop, 'branch' => $agent->branch];
        });
    }

    /** The PC behind a token, while its shop and branch are open and the plan includes print orders. */
    public static function byToken(string $token): ?object
    {
        $agent = DB::table('print_agents')->join('branches', function (JoinClause $join): void {
            $join->on('branches.id', '=', 'print_agents.branch_id')->on('branches.tenant_id', '=', 'print_agents.tenant_id');
        })->join('tenants', 'tenants.id', '=', 'print_agents.tenant_id')
            ->where('print_agents.token_hash', hash('sha256', $token))->whereNull('print_agents.revoked_at')
            ->where('tenants.status', 'active')->where('branches.status', 'active')->whereNull('branches.archived_at')
            ->first(['print_agents.*', 'tenants.name_bn as shop', 'branches.name_bn as branch']);

        return $agent !== null && PrintOrders::allowed($agent->tenant_id) ? $agent : null;
    }

    /**
     * Notes that the PC is there, and what printers it has when it says.
     *
     * @param  array{all: list<string>, mono: ?string, colour: ?string}|null  $printers
     */
    public static function seen(object $agent, ?array $printers = null): void
    {
        DB::table('print_agents')->where('id', $agent->id)->update([
            'last_seen_at' => now(),
            ...($printers === null ? [] : ['printers' => json_encode($printers, JSON_THROW_ON_ERROR)]),
        ]);
    }

    public static function paused(object $agent): bool
    {
        return (bool) DB::table('print_agents')->where('id', $agent->id)->value('paused');
    }

    /** @return list<int> the files the PC may still print; one it holds that is not here has been taken from it */
    public static function inHand(object $agent): array
    {
        return DB::table('print_jobs')->where('tenant_id', $agent->tenant_id)->where('print_agent_id', $agent->id)
            ->where('state', 'sending')->orderBy('id')->pluck('id')->map(fn (mixed $id): int => (int) $id)->all();
    }

    /**
     * Gives the PC the oldest auto order that waits, all of it, or nothing. A PC asks only when it has nothing in hand,
     * so anything still marked as with it was lost on the way and may or may not be on paper.
     *
     * @return array{id: int, number: int, customer: string, pageLimit: int, jobs: list<array<string, mixed>>}|null
     */
    public static function claim(object $agent): ?array
    {
        return DB::transaction(function () use ($agent): ?array {
            // The branch row is locked, so that two PCs cannot take one order.
            self::lockBranch($agent);
            self::abandon($agent);
            if (self::paused($agent)) {
                return null;
            }
            self::holdLate($agent);
            $readable = fn (): Builder => FileTransfers::inbox($agent)->select('files.id');
            $order = PrintOrders::recent($agent)->where('queue_tokens.auto', true)->whereIn('queue_tokens.state', ['new', 'printing'])
                ->whereExists(fn (Builder $jobs): Builder => $jobs->select(DB::raw(1))->from('print_jobs')
                    ->whereColumn('print_jobs.tenant_id', 'queue_tokens.tenant_id')
                    ->whereColumn('print_jobs.queue_token_id', 'queue_tokens.id')
                    ->where('print_jobs.state', 'waiting')->whereIn('print_jobs.file_id', $readable()))
                ->orderBy('queue_tokens.id')->lockForUpdate()->first();
            if ($order === null) {
                return null;
            }
            $jobs = DB::table('print_jobs')->where('tenant_id', $agent->tenant_id)->where('queue_token_id', $order->id)
                ->where('state', 'waiting')->whereIn('file_id', $readable())->orderBy('id')->get();
            $files = FileTransfers::inbox($agent)->whereIn('files.id', $jobs->pluck('file_id')->all())
                ->get(['files.id', 'files.original_name', 'files.mime', 'files.scan_status'])->keyBy('id');
            DB::table('print_jobs')->whereIn('id', $jobs->pluck('id')->all())
                ->update(['state' => 'sending', 'print_agent_id' => $agent->id, 'claimed_at' => now()]);
            DB::table('queue_tokens')->where('id', $order->id)->update(['state' => 'printing', 'updated_at' => now()]);
            $limit = (int) DB::table('upload_counters')->where('tenant_id', $agent->tenant_id)->where('id', $order->upload_counter_id)->value('auto_max_pages');
            // Staff who send an order again that was too long have looked at it and said yes.
            $approved = $jobs->contains('problem', 'too_many_pages');
            $left = $limit * self::SENDER_DAY_ORDERS - self::senderPages($agent, $order);
            if (! $approved && $left <= 0) {
                DB::table('print_jobs')->whereIn('id', $jobs->pluck('id')->all())->update(['state' => 'held', 'problem' => 'too_many_pages']);
                self::refresh($agent->tenant_id, $order->id);

                // The PC asks again in a moment and is given the next order.
                return null;
            }

            return [
                'id' => (int) $order->id,
                'number' => (int) $order->token_no,
                'customer' => $order->customer_name,
                // The PC counts the pages and holds an order with more than this; 0 is no limit.
                'pageLimit' => $approved ? 0 : min($limit, $left),
                'jobs' => $jobs->map(function (object $job) use ($files): array {
                    $file = $files->get($job->file_id);
                    $settings = json_decode($job->settings, true, flags: JSON_THROW_ON_ERROR);

                    return [
                        'id' => (int) $job->id,
                        'name' => $file->original_name,
                        'kind' => str_starts_with($file->mime, 'image/') ? 'image' : 'pdf',
                        // Not checked on the server: the PC must check it before printing.
                        'unscanned' => $file->scan_status === 'unscanned',
                        'colour' => (bool) $settings['colour'],
                        'copies' => (int) $job->copies,
                        'sides' => (int) $settings['sides'],
                        'paper' => $settings['paper'],
                        'range' => $settings['range'] ?? '',
                    ];
                })->all(),
            ];
        });
    }

    /** The file of a job the PC is printing now; no other file is handed to it. */
    public static function file(object $agent, int $job): object
    {
        $file = DB::table('print_jobs')->where('tenant_id', $agent->tenant_id)->where('id', $job)
            ->where('print_agent_id', $agent->id)->where('state', 'sending')->value('file_id');
        $record = $file === null ? null
            : FileTransfers::inbox($agent)->where('files.id', $file)->first(['files.storage_key', 'files.original_name', 'files.mime']);
        abort_if($record === null, 404);

        return $record;
    }

    /**
     * What became of a file: printed, held for a person with the reason, or given back untouched.
     *
     * @param  'printed'|'held'|'released'  $status
     */
    public static function result(object $agent, int $id, string $status, ?string $problem, ?int $pages): void
    {
        DB::transaction(function () use ($agent, $id, $status, $problem, $pages): void {
            $own = fn (): Builder => DB::table('print_jobs')->where('tenant_id', $agent->tenant_id)->where('id', $id)
                ->where('print_agent_id', $agent->id);
            $order = $own()->value('queue_token_id');
            abort_if($order === null, 404);
            // The order before its job, the same way round as when staff change it.
            DB::table('queue_tokens')->where('id', $order)->lockForUpdate()->first();
            $job = $own()->lockForUpdate()->first();
            if ($job === null) {
                return;
            }
            // A PC that was thought lost and says the file is on paper is believed: printing it again would waste it.
            $late = $status === 'printed' && ($job->state === 'waiting' || ($job->state === 'held' && $job->problem === 'unsure'));
            if ($job->state !== 'sending' && ! $late) {
                return;
            }
            $now = now();
            $own()->update(match ($status) {
                'printed' => [
                    'state' => 'printed', 'problem' => null, 'completed_at' => $now,
                    'settings' => json_encode([...json_decode($job->settings, true, flags: JSON_THROW_ON_ERROR), 'pages' => $pages], JSON_THROW_ON_ERROR),
                ],
                'held' => ['state' => 'held', 'problem' => $problem],
                default => ['state' => 'waiting', 'print_agent_id' => null, 'claimed_at' => null],
            });
            self::refresh($agent->tenant_id, $order);
            if ($status === 'printed') {
                AuditLog::append('print.order_printed', 'queue_token', $order, $agent->tenant_id, null, ['branch_id' => $agent->branch_id]);
            }
        });
    }

    /** Sets where an order stands from where its files stand. One that is ready, handed over or closed stays so. */
    public static function refresh(int $tenantId, int $orderId): void
    {
        $order = DB::table('queue_tokens')->where('tenant_id', $tenantId)->where('id', $orderId)->first(['id', 'state', 'auto']);
        if ($order === null || in_array($order->state, ['ready', 'done', 'unclaimed'], true)) {
            return;
        }
        $states = DB::table('print_jobs')->where('tenant_id', $tenantId)->where('queue_token_id', $orderId)->pluck('state');
        $state = match (true) {
            $states->every(fn (string $job): bool => $job === 'printed') => 'ready',
            $states->intersect(['printed', 'sending'])->isNotEmpty() => 'printing',
            // Nothing of an auto order has been printed or is being: it is as new. Staff who have begun one keep it.
            (bool) $order->auto => 'new',
            default => $order->state,
        };
        if ($state !== $order->state) {
            DB::table('queue_tokens')->where('id', $orderId)->update(['state' => $state, 'updated_at' => now()]);
        }
    }

    /**
     * Leaves to a person the orders that have waited too long, such as those sent while the PC was switched off.
     * Staff who send one again start its wait afresh.
     */
    private static function holdLate(object $agent): void
    {
        $orders = PrintOrders::recent($agent)->where('queue_tokens.auto', true)->whereIn('queue_tokens.state', ['new', 'printing'])
            ->where('queue_tokens.updated_at', '<', now()->subHours(self::AUTO_WAIT_HOURS))->pluck('queue_tokens.id');
        if ($orders->isNotEmpty()) {
            DB::table('print_jobs')->where('tenant_id', $agent->tenant_id)->whereIn('queue_token_id', $orders)
                ->where('state', 'waiting')->update(['state' => 'held', 'problem' => 'waited_too_long']);
        }
    }

    /** Pages the PCs have printed by themselves, on the order's day, for whoever sent it. */
    private static function senderPages(object $agent, object $order): int
    {
        if ($order->sender_hash === null) {
            return 0;
        }

        return (int) DB::table('print_jobs')->join('queue_tokens', function (JoinClause $join): void {
            $join->on('queue_tokens.id', '=', 'print_jobs.queue_token_id')->on('queue_tokens.tenant_id', '=', 'print_jobs.tenant_id');
        })->where('queue_tokens.tenant_id', $agent->tenant_id)->where('queue_tokens.branch_id', $agent->branch_id)
            ->where('queue_tokens.service_date', $order->service_date)->where('queue_tokens.sender_hash', $order->sender_hash)
            ->where('queue_tokens.auto', true)->where('print_jobs.state', 'printed')->whereNotNull('print_jobs.print_agent_id')
            ->get(['print_jobs.copies', 'print_jobs.settings'])
            ->sum(fn (object $job): int => (int) $job->copies * (int) (json_decode($job->settings, true, flags: JSON_THROW_ON_ERROR)['pages'] ?? 1));
    }

    /** @return array{all: list<string>, mono: ?string, colour: ?string} */
    private static function printers(object $agent): array
    {
        return [
            'all' => [], 'mono' => null, 'colour' => null,
            ...($agent->printers === null ? [] : json_decode($agent->printers, true, flags: JSON_THROW_ON_ERROR)),
        ];
    }

    /** What the PC had in hand and never reported is held: it may be on paper. */
    private static function abandon(object $agent): void
    {
        $lost = fn (): Builder => DB::table('print_jobs')->where('tenant_id', $agent->tenant_id)
            ->where('print_agent_id', $agent->id)->where('state', 'sending');
        /** @var Collection<int, int> $orders */
        $orders = $lost()->distinct()->pluck('queue_token_id');
        if ($orders->isEmpty()) {
            return;
        }
        $lost()->update(['state' => 'held', 'problem' => 'unsure']);
        foreach ($orders as $order) {
            self::refresh($agent->tenant_id, $order);
        }
    }

    /** @return array{code: string, expiresAt: string} */
    private static function newCode(int $id): array
    {
        do {
            $code = '';
            for ($at = 0; $at < self::CODE_LENGTH; $at++) {
                $code .= self::CODE_ALPHABET[random_int(0, strlen(self::CODE_ALPHABET) - 1)];
            }
        } while (DB::table('print_agents')->where('pair_code_hash', hash('sha256', $code))->exists());
        $expires = now()->addMinutes(self::CODE_MINUTES);
        DB::table('print_agents')->where('id', $id)->update([
            'pair_code_hash' => hash('sha256', $code), 'pair_expires_at' => $expires, 'token_hash' => null,
            'last_seen_at' => null, 'updated_at' => now(),
        ]);

        return ['code' => $code, 'expiresAt' => $expires->toIso8601String()];
    }

    private static function lockBranch(object $workspace): void
    {
        DB::table('branches')->where('tenant_id', $workspace->tenant_id)->where('id', $workspace->branch_id)->lockForUpdate()->first();
    }

    private static function audit(string $event, int $id, object $workspace, int $actor): void
    {
        AuditLog::append($event, 'print_agent', $id, $workspace->tenant_id, $actor, ['branch_id' => $workspace->branch_id]);
    }
}
