<?php

namespace App\Http\Controllers;

use App\AuditLog;
use App\ListQuery;
use App\MessageLog;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

/** The platform owner's history of the mail and SMS that were sent, or could not be. */
class PlatformMessageController extends Controller
{
    public function index(Request $request): Response
    {
        $term = ListQuery::term($request);
        $channel = in_array($request->query('channel'), [MessageLog::MAIL, MessageLog::SMS], true) ? $request->query('channel') : null;
        $result = in_array($request->query('result'), ['sent', 'failed'], true) ? $request->query('result') : null;

        $messages = ListQuery::contains(DB::table('message_logs'), $term, ['message_logs.recipient', 'users.name'])
            ->leftJoin('users', 'users.id', '=', 'message_logs.user_id')
            ->when($channel !== null, fn (Builder $query) => $query->where('message_logs.channel', $channel))
            ->when($result !== null, fn (Builder $query) => $query->where('message_logs.sent', $result === 'sent'))
            ->orderByDesc('message_logs.id')
            ->paginate(20, [
                'message_logs.id', 'message_logs.channel', 'message_logs.kind', 'message_logs.recipient', 'message_logs.user_id',
                'message_logs.sent', 'message_logs.error', 'message_logs.created_at', 'users.name',
            ])
            ->withQueryString()
            ->through(fn (object $message): array => [
                'id' => $message->id,
                'channel' => $message->channel,
                'kind' => $message->kind,
                'recipient' => $message->recipient,
                'name' => $message->name,
                'sent' => (bool) $message->sent,
                'error' => MessageLog::reason($message->error),
                'created_at' => $message->created_at,
                'resendUrl' => $message->user_id !== null && in_array($message->kind, MessageLog::RESENDABLE, true)
                    ? route('admin.messaging.resend', $message->id) : null,
            ]);

        return Inertia::render('PlatformMessages', [
            'messages' => $messages,
            'query' => ['q' => $term, 'sort' => 'newest', 'dir' => 'desc'],
            'filters' => ['channel' => $channel, 'result' => $result],
            'settingsUrl' => route('admin.messaging.index'),
        ]);
    }

    public function resend(Request $request, int $message): RedirectResponse
    {
        $entry = DB::table('message_logs')->where('id', $message)->first();
        abort_if($entry === null, 404);

        MessageLog::resend($entry);
        AuditLog::append('platform.message_resent', 'message_log', (int) $entry->id, null, (int) $request->user()->getKey(), [
            'channel' => $entry->channel, 'kind' => $entry->kind,
        ]);

        return back()->with('status', __('messaging.resent'));
    }
}
