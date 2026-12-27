<?php

namespace App\Http\Controllers;

use App\Http\Requests\OpenSupportTicketRequest;
use App\Http\Requests\SupportMessageRequest;
use App\ListQuery;
use App\SupportTickets;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** The shop owner's side of support: write to the platform team and read the answers. */
class SupportController extends Controller
{
    public function index(Request $request): Response
    {
        $shop = SupportTickets::ownedShop($request);
        $term = ListQuery::term($request);
        $order = ListQuery::sort($request, ['latest' => 'desc', 'subject' => 'asc'], 'latest');
        $listing = ListQuery::contains(SupportTickets::forShop($shop->id), $term, ['subject']);
        if ($order['sort'] === 'subject') {
            $listing->orderBy('subject', $order['dir'])->orderByDesc('id');
        } else {
            // Closed requests stay below the ones still waiting.
            $listing->orderByRaw("CASE WHEN state = 'closed' THEN 1 ELSE 0 END")->orderBy('last_message_at', $order['dir'])->orderBy('id', $order['dir']);
        }
        $tickets = $listing->paginate(15, ['id', 'subject', 'state', 'priority', 'last_message_at'])->appends(ListQuery::carried($request, $term, $order));

        return Inertia::render('SupportTickets', [
            'shop' => ['name_bn' => $shop->name_bn, 'name_en' => $shop->name_en],
            'query' => ['q' => $term, ...$order],
            'tickets' => $tickets->through(fn (object $ticket): array => [
                ...(array) $ticket, 'url' => route('support.show', [$shop->slug, $ticket->id]),
            ]),
            'createUrl' => route('support.create', $shop->slug),
        ]);
    }

    public function create(Request $request): Response
    {
        $shop = SupportTickets::ownedShop($request);

        return Inertia::render('SupportTicketForm', [
            'shop' => ['name_bn' => $shop->name_bn, 'name_en' => $shop->name_en],
            'saveUrl' => route('support.store', $shop->slug),
            'indexUrl' => route('support.index', $shop->slug),
        ]);
    }

    public function store(OpenSupportTicketRequest $request): RedirectResponse
    {
        $input = $request->validated();
        $id = SupportTickets::open($request, trim($input['subject']), trim($input['body']), $input['priority']);

        return to_route('support.show', [$request->route('shop'), $id])->with('status', __('support.opened'));
    }

    public function show(Request $request): Response
    {
        $shop = SupportTickets::ownedShop($request);
        $ticket = SupportTickets::forShop($shop->id)->where('id', $request->route('ticket'))
            ->first(['id', 'subject', 'state', 'priority', 'created_at', 'last_message_at']);
        abort_if($ticket === null, 404);
        $thread = SupportTickets::thread($shop->id, $ticket->id);
        $open = $ticket->state !== 'closed';

        return Inertia::render('SupportTicket', [
            'shop' => ['name_bn' => $shop->name_bn, 'name_en' => $shop->name_en],
            'ticket' => (array) $ticket,
            'messages' => array_map(fn (object $message): array => [
                'id' => $message->id, 'body' => $message->body, 'created_at' => $message->created_at,
                'from_platform' => (bool) $message->from_platform, 'author' => $message->from_platform ? null : $message->author,
            ], array_slice($thread, 0, SupportTickets::MESSAGE_LIMIT)),
            'replyUrl' => $open ? route('support.reply', [$shop->slug, $ticket->id]) : null,
            'closeUrl' => $open ? route('support.close', [$shop->slug, $ticket->id]) : null,
            'indexUrl' => route('support.index', $shop->slug),
            'createUrl' => route('support.create', $shop->slug),
        ]);
    }

    public function reply(SupportMessageRequest $request): RedirectResponse
    {
        SupportTickets::reply($request, (int) $request->route('ticket'), trim($request->validated('body')), platform: false);

        return to_route('support.show', [$request->route('shop'), $request->route('ticket')])->with('status', __('support.sent'));
    }

    public function close(Request $request): RedirectResponse
    {
        SupportTickets::close($request, (int) $request->route('ticket'), platform: false);

        return to_route('support.show', [$request->route('shop'), $request->route('ticket')])->with('status', __('support.closed_done'));
    }
}
