<?php

namespace App;

use App\Http\Middleware\EnsurePlatformSecondFactor;
use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * FR-01-13: a shop owner writes to the platform team, and people with shop-review access answer.
 * Messages are plain text and only ever added. An owner sees only their own shops' tickets. The
 * platform team never sees anything but the ticket thread through this class.
 */
final class SupportTickets
{
    public const STATES = ['open', 'answered', 'closed'];

    public const PRIORITIES = ['normal', 'urgent'];

    /** A shop that already waits for answers on this many tickets must wait before opening more. */
    public const OPEN_LIMIT = 5;

    public const MESSAGE_LIMIT = 100;

    /** Shops that are not archived can still ask for help, for example to ask why a shop is suspended. */
    private const SHOP_STATUSES = ['pending', 'active', 'suspended'];

    /** The shop the signed-in person owns, found from the address. Anyone else gets a 404. */
    public static function ownedShop(Request $request): object
    {
        $shop = WorkspaceAccess::ownedShops($request->user())->where('tenants.slug', $request->route('shop'))
            ->whereIn('tenants.status', self::SHOP_STATUSES)->first(['tenants.id', 'tenants.slug', 'tenants.name_bn', 'tenants.name_en']);
        abort_if($shop === null, 404);

        return $shop;
    }

    public static function forShop(int $tenantId): Builder
    {
        return DB::table('support_tickets')->where('support_tickets.tenant_id', $tenantId);
    }

    /** @return array<int, object> messages of a ticket with the name of each author, oldest first */
    public static function thread(int $tenantId, int $ticketId): array
    {
        return DB::table('ticket_messages')->join('users', 'users.id', '=', 'ticket_messages.author_user_id')
            ->where('ticket_messages.tenant_id', $tenantId)->where('ticket_messages.ticket_id', $ticketId)
            ->orderBy('ticket_messages.id')->limit(self::MESSAGE_LIMIT + 1)
            ->get(['ticket_messages.id', 'ticket_messages.body', 'ticket_messages.from_platform', 'ticket_messages.created_at', 'users.name as author'])->all();
    }

    public static function open(Request $request, string $subject, string $body, string $priority): int
    {
        return DB::transaction(function () use ($request, $subject, $body, $priority): int {
            $actor = self::activeActor($request);
            $tenant = DB::table('tenants')->where('slug', $request->route('shop'))->lockForUpdate()->firstOrFail(['id', 'status']);
            abort_unless(WorkspaceAccess::ownedShops($actor)->where('tenants.id', $tenant->id)->exists() && in_array($tenant->status, self::SHOP_STATUSES, true), 404);

            $waiting = DB::table('support_tickets')->where('tenant_id', $tenant->id)->where('state', '!=', 'closed')->count();
            if ($waiting >= self::OPEN_LIMIT) {
                throw ValidationException::withMessages(['subject' => __('support.too_many_open', ['count' => self::OPEN_LIMIT])]);
            }

            $now = now();
            $id = DB::table('support_tickets')->insertGetId([
                'tenant_id' => $tenant->id, 'opened_by' => $actor->getKey(), 'subject' => $subject, 'state' => 'open', 'priority' => $priority,
                'last_message_at' => $now, 'created_at' => $now, 'updated_at' => $now,
            ]);
            self::addMessage($tenant->id, $id, $actor, false, $body, $now);
            AuditLog::append('support.ticket_opened', 'support_ticket', $id, $tenant->id, $actor->getKey(), ['priority' => $priority]);

            return $id;
        }, 3);
    }

    public static function reply(Request $request, int $ticketId, string $body, bool $platform): void
    {
        DB::transaction(function () use ($request, $ticketId, $body, $platform): void {
            [$actor, $ticket] = self::lockedTicket($request, $ticketId, $platform);
            if ($ticket->state === 'closed') {
                throw ValidationException::withMessages(['body' => __('support.closed')]);
            }
            if (DB::table('ticket_messages')->where('tenant_id', $ticket->tenant_id)->where('ticket_id', $ticket->id)->count() >= self::MESSAGE_LIMIT) {
                throw ValidationException::withMessages(['body' => __('support.too_long_thread')]);
            }

            $now = now();
            self::addMessage($ticket->tenant_id, $ticket->id, $actor, $platform, $body, $now);
            DB::table('support_tickets')->where('id', $ticket->id)->update([
                'state' => $platform ? 'answered' : 'open', 'last_message_at' => $now, 'updated_at' => $now,
                'assigned_user_id' => $platform ? ($ticket->assigned_user_id ?? $actor->getKey()) : $ticket->assigned_user_id,
            ]);
            AuditLog::append('support.ticket_replied', 'support_ticket', $ticket->id, $ticket->tenant_id, $actor->getKey(), ['from_platform' => $platform]);
        }, 3);
    }

    public static function close(Request $request, int $ticketId, bool $platform): void
    {
        DB::transaction(function () use ($request, $ticketId, $platform): void {
            [$actor, $ticket] = self::lockedTicket($request, $ticketId, $platform);
            if ($ticket->state === 'closed') {
                return;
            }
            $now = now();
            DB::table('support_tickets')->where('id', $ticket->id)->update(['state' => 'closed', 'closed_at' => $now, 'updated_at' => $now]);
            AuditLog::append('support.ticket_closed', 'support_ticket', $ticket->id, $ticket->tenant_id, $actor->getKey(), ['from_platform' => $platform]);
        }, 3);
    }

    /** The platform team takes a ticket or lets it go. */
    public static function assign(Request $request, int $ticketId, bool $take): void
    {
        DB::transaction(function () use ($request, $ticketId, $take): void {
            [$actor, $ticket] = self::lockedTicket($request, $ticketId, true);
            $assignee = $take ? $actor->getKey() : null;
            if ($ticket->assigned_user_id === $assignee) {
                return;
            }
            DB::table('support_tickets')->where('id', $ticket->id)->update(['assigned_user_id' => $assignee, 'updated_at' => now()]);
            AuditLog::append($take ? 'support.ticket_taken' : 'support.ticket_released', 'support_ticket', $ticket->id, $ticket->tenant_id, $actor->getKey(), []);
        }, 3);
    }

    public static function setPriority(Request $request, int $ticketId, string $priority): void
    {
        DB::transaction(function () use ($request, $ticketId, $priority): void {
            [$actor, $ticket] = self::lockedTicket($request, $ticketId, true);
            if ($ticket->priority === $priority) {
                return;
            }
            DB::table('support_tickets')->where('id', $ticket->id)->update(['priority' => $priority, 'updated_at' => now()]);
            AuditLog::append('support.ticket_priority_changed', 'support_ticket', $ticket->id, $ticket->tenant_id, $actor->getKey(), [
                'from' => $ticket->priority, 'to' => $priority,
            ]);
        }, 3);
    }

    /**
     * Locks the person and the ticket and checks, again, that this person may act on it. A platform
     * person needs shop-review access and a confirmed second factor. An owner needs to own the shop.
     *
     * @return array{0: User, 1: object}
     */
    private static function lockedTicket(Request $request, int $ticketId, bool $platform): array
    {
        $actor = self::activeActor($request);
        $ticket = DB::table('support_tickets')->where('id', $ticketId)->lockForUpdate()->first();
        abort_if($ticket === null, 404);

        if ($platform) {
            abort_unless($actor->canReviewShops() && EnsurePlatformSecondFactor::confirmedFor($actor, $request->session()), 403);
        } else {
            $shop = DB::table('tenants')->where('id', $ticket->tenant_id)->first(['slug', 'status']);
            abort_unless($shop !== null && $shop->slug === $request->route('shop') && in_array($shop->status, self::SHOP_STATUSES, true)
                && WorkspaceAccess::ownedShops($actor)->where('tenants.id', $ticket->tenant_id)->exists(), 404);
        }

        return [$actor, $ticket];
    }

    private static function activeActor(Request $request): User
    {
        $actor = User::query()->lockForUpdate()->findOrFail($request->user()->getKey());
        abort_unless($actor->status === 'active' && $actor->hasVerifiedEmail(), 403);

        return $actor;
    }

    private static function addMessage(int $tenantId, int $ticketId, User $author, bool $platform, string $body, mixed $at): void
    {
        DB::table('ticket_messages')->insert([
            'tenant_id' => $tenantId, 'ticket_id' => $ticketId, 'author_user_id' => $author->getKey(),
            'from_platform' => $platform, 'body' => $body, 'created_at' => $at,
        ]);
    }
}
