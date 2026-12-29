<?php

namespace App\Http\Controllers;

use App\FileTransfers;
use App\PrintAgents;
use App\PrintOrders;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * What a shop PC's print program asks of the server. Every answer is JSON but the file itself. All calls but the first
 * carry the PC's token (AuthenticatePrintAgent).
 */
class AgentApiController extends Controller
{
    /** Connects the PC with the code a manager read off the screen. */
    public function pair(Request $request): JsonResponse
    {
        $data = $request->validate(['code' => ['required', 'string', 'max:20'], ...$this->printerRules('required')]);
        $connected = PrintAgents::pair($data['code'], $this->printers($data));

        return $connected === null ? $this->answer(['message' => 'code'], 422) : $this->answer($connected);
    }

    /** The PC has nothing in hand and asks for the next order. */
    public function poll(Request $request): JsonResponse
    {
        $agent = $this->agent($request);
        $data = $request->validate($this->printerRules('sometimes'));
        PrintAgents::seen($agent, isset($data['printers']) ? $this->printers($data) : null);
        $order = PrintAgents::claim($agent);

        return $this->answer(['paused' => PrintAgents::paused($agent), 'order' => $order]);
    }

    /** The PC is busy and still there. */
    public function ping(Request $request): JsonResponse
    {
        $agent = $this->agent($request);
        PrintAgents::seen($agent);

        return $this->answer(['paused' => PrintAgents::paused($agent), 'jobs' => PrintAgents::inHand($agent)]);
    }

    public function file(Request $request, int $job): StreamedResponse
    {
        $file = PrintAgents::file($this->agent($request), $job);
        $disk = Storage::disk('transfer');
        abort_unless($disk->exists($file->storage_key), 404);

        return $disk->response($file->storage_key, $file->original_name, [
            ...FileTransfers::PRIVATE_HEADERS,
            'Content-Type' => $file->mime,
        ], 'attachment');
    }

    public function result(Request $request, int $job): JsonResponse
    {
        $agent = $this->agent($request);
        $data = $request->validate([
            'status' => ['required', 'string', 'in:printed,held,released'],
            'problem' => ['nullable', 'required_if:status,held', 'string', Rule::in(PrintAgents::PROBLEMS)],
            'pages' => ['nullable', 'integer', 'between:0,'.PrintOrders::MAX_PAGES],
        ]);
        PrintAgents::seen($agent);
        PrintAgents::result($agent, $job, $data['status'], $data['problem'] ?? null, isset($data['pages']) ? (int) $data['pages'] : null);

        return $this->answer(['paused' => PrintAgents::paused($agent)]);
    }

    /** @return array<string, list<string>> */
    private function printerRules(string $presence): array
    {
        return [
            'printers' => [$presence, 'array'],
            'printers.all' => ['nullable', 'array', 'list', 'max:40'],
            'printers.all.*' => ['string', 'max:200'],
            'printers.mono' => ['nullable', 'string', 'max:200'],
            'printers.colour' => ['nullable', 'string', 'max:200'],
        ];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array{all: list<string>, mono: ?string, colour: ?string}
     */
    private function printers(array $data): array
    {
        return [
            'all' => array_values($data['printers']['all'] ?? []),
            'mono' => $data['printers']['mono'] ?? null,
            'colour' => $data['printers']['colour'] ?? null,
        ];
    }

    private function agent(Request $request): object
    {
        return $request->attributes->get('print_agent');
    }

    /** @param  array<string, mixed>  $body */
    private function answer(array $body, int $status = 200): JsonResponse
    {
        return response()->json($body, $status, FileTransfers::PRIVATE_HEADERS);
    }
}
