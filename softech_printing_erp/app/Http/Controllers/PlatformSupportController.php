<?php

namespace App\Http\Controllers;

use App\Http\Requests\SupportMessageRequest;
use App\SupportTickets;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/** The platform team's side of support. Only people who can review shops reach it, after the second factor. */
class PlatformSupportController extends Controller
{
    public function index(Request $request): Response
    {
        $state = $request->query('state');
        $state = in_array($state, SupportTickets::STATES, true) ? $state : 'open';
        $tickets = DB::table('support_tickets')->join('tenants', 'tenants.id', '=', 'support_tickets.tenant_id')
            ->leftJoin('users as assignee', 'assignee.id', '=', 'support_tickets.assigned_user_id')
            ->where('support_tickets.state', $state)
            ->orderByRaw("CASE WHEN support_tickets.priority = 'urgent' THEN 0 ELSE 1 END")
            ->when($state === 'open', fn ($query) => $query->orderBy('support_tickets.last_message_at'), fn ($query) => $query->orderByDesc('support_tickets.last_message_at'))
            ->orderBy('support_tickets.id')
            ->paginate(20, [
                'support_tickets.id', 'support_tickets.subject', 'support_tickets.priority', 'support_tickets.last_message_at', 'support_tickets.assigned_user_id',
                'tenants.name_bn', 'tenants.name_en', 'tenants.slug', 'assignee.name as assignee',
            ])->appends(['state' => $state]);

        return Inertia::render('PlatformSupport', [
            'state' => $state,
            'tickets' => $tickets->through(fn (object $ticket): array => [
                'id' => $ticket->id, 'subject' => $ticket->subject, 'priority' => $ticket->priority, 'last_message_at' => $ticket->last_message_at,
                'name_bn' => $ticket->name_bn, 'name_en' => $ticket->name_en, 'shop_code' => $ticket->slug,
                'assignee' => $ticket->assignee, 'mine' => $ticket->assigned_user_id === $request->user()->getKey(),
                'url' => route('admin.support.show', $ticket->id),
            ]),
            'ticket' => null,
        ]);
    }

    public function show(Request $request, string $ticket): Response
    {
        $row = DB::table('support_tickets')->join('tenants', 'tenants.id', '=', 'support_tickets.tenant_id')
            ->join('users as opener', 'opener.id', '=', 'support_tickets.opened_by')
            ->leftJoin('users as assignee', 'assignee.id', '=', 'support_tickets.assigned_user_id')
            ->where('support_tickets.id', $ticket)->first([
                'support_tickets.id', 'support_tickets.tenant_id', 'support_tickets.subject', 'support_tickets.state', 'support_tickets.priority',
                'support_tickets.created_at', 'support_tickets.assigned_user_id', 'tenants.name_bn', 'tenants.name_en', 'tenants.slug',
                'opener.name as opener', 'assignee.name as assignee',
            ]);
        abort_if($row === null, 404);
        $open = $row->state !== 'closed';
        $mine = $row->assigned_user_id === $request->user()->getKey();

        return Inertia::render('PlatformSupport', [
            'state' => $row->state,
            'tickets' => null,
            'ticket' => [
                'id' => $row->id, 'subject' => $row->subject, 'state' => $row->state, 'priority' => $row->priority, 'created_at' => $row->created_at,
                'name_bn' => $row->name_bn, 'name_en' => $row->name_en, 'shop_code' => $row->slug, 'shopUrl' => route('admin.shops.show', $row->slug),
                'opener' => $row->opener, 'assignee' => $row->assignee, 'mine' => $mine,
                'messages' => array_map(fn (object $message): array => (array) $message, array_slice(SupportTickets::thread($row->tenant_id, $row->id), 0, SupportTickets::MESSAGE_LIMIT)),
                'replyUrl' => $open ? route('admin.support.reply', $row->id) : null,
                'closeUrl' => $open ? route('admin.support.close', $row->id) : null,
                'assignUrl' => $open ? route('admin.support.assign', [$row->id, $mine ? 'release' : 'take']) : null,
                'priorityUrl' => $open ? route('admin.support.priority', $row->id) : null,
                'indexUrl' => route('admin.support.index', ['state' => $row->state]),
            ],
        ]);
    }

    public function reply(SupportMessageRequest $request, string $ticket): RedirectResponse
    {
        SupportTickets::reply($request, (int) $ticket, trim($request->validated('body')), platform: true);

        return to_route('admin.support.show', $ticket)->with('status', __('support.sent'));
    }

    public function close(Request $request, string $ticket): RedirectResponse
    {
        SupportTickets::close($request, (int) $ticket, platform: true);

        return to_route('admin.support.show', $ticket)->with('status', __('support.closed_done'));
    }

    public function assign(Request $request, string $ticket, string $action): RedirectResponse
    {
        SupportTickets::assign($request, (int) $ticket, $action === 'take');

        return to_route('admin.support.show', $ticket);
    }

    public function priority(Request $request, string $ticket): RedirectResponse
    {
        $priority = $request->validate(['priority' => ['required', Rule::in(SupportTickets::PRIORITIES)]])['priority'];
        SupportTickets::setPriority($request, (int) $ticket, $priority);

        return to_route('admin.support.show', $ticket);
    }
}
