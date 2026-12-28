<?php

namespace App\Http\Controllers;

use App\FileTransfers;
use App\TransferCounter;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

/** The staff side of the counter QRs; FileTransferController shows them on the studio page. */
class TransferCounterController extends Controller
{
    public function store(Request $request): RedirectResponse
    {
        $workspace = $this->manager($request);
        TransferCounter::create($workspace, $this->name($request), $request->user()->getKey());

        return $this->studio();
    }

    public function rename(Request $request, int $counter): RedirectResponse
    {
        $workspace = $this->manager($request);
        TransferCounter::rename($workspace, $counter, $this->name($request), $request->user()->getKey());

        return $this->studio();
    }

    public function replace(Request $request, int $counter): RedirectResponse
    {
        TransferCounter::replace($this->manager($request), $counter, $request->user()->getKey());

        return $this->studio();
    }

    public function state(Request $request, int $counter): RedirectResponse
    {
        $workspace = $this->manager($request);
        $active = $request->validate(['active' => ['required', 'boolean']])['active'];
        TransferCounter::setActive($workspace, $counter, (bool) $active, $request->user()->getKey());

        return $this->studio();
    }

    public function mode(Request $request, int $counter): RedirectResponse
    {
        $workspace = $this->manager($request);
        $data = $request->validate([
            'mode' => ['required', 'string', 'in:file,print,auto'],
            'auto_max_pages' => ['nullable', 'integer', 'between:1,'.TransferCounter::MAX_AUTO_PAGES],
        ], ['auto_max_pages.between' => __('orders.auto_pages', ['max' => TransferCounter::MAX_AUTO_PAGES])]);
        TransferCounter::setMode($workspace, $counter, $data['mode'], isset($data['auto_max_pages']) ? (int) $data['auto_max_pages'] : null, $request->user()->getKey());

        return $this->studio();
    }

    /** Anyone who can use a counter may change its code of the day. */
    public function code(Request $request, int $counter): RedirectResponse
    {
        TransferCounter::changeCode(FileTransfers::workspace($request), $counter, $request->user()->getKey());

        return $this->studio();
    }

    public function poster(Request $request, int $counter): Response
    {
        $workspace = FileTransfers::workspace($request);
        $record = TransferCounter::find($workspace, $counter);
        abort_if($record === null, 404);
        $url = $record->state === 'active' ? TransferCounter::url($record) : null;
        if ($url === null) {
            return $this->studio();
        }

        // Today's code is deliberately not given to this page: a printed code would be no code at all.
        return Inertia::render('TransferPoster', [
            'shop' => FileTransfers::shop($workspace),
            'counterName' => $record->name,
            'url' => $url,
            'localOnly' => TransferCounter::localOnly($request->getHost()),
            'studioUrl' => route('transfer.studio'),
            'maxMiB' => FileTransfers::limits()['file'],
            'maxFiles' => FileTransfers::MAX_FILES,
            'keptHours' => FileTransfers::RETENTION_HOURS,
        ])->toResponse($request)->withHeaders(FileTransfers::PRIVATE_HEADERS);
    }

    private function manager(Request $request): object
    {
        $workspace = FileTransfers::workspace($request);
        abort_unless(TransferCounter::canManage($request->user(), $workspace->tenant_id), 403);

        return $workspace;
    }

    /** A counter's name as typed, on one line without invisible control characters. */
    private function name(Request $request): string
    {
        $name = $request->input('name');
        if (is_string($name)) {
            $request->merge(['name' => TransferCounter::cleanName($name) ?: null]);
        }

        return $request->validate(['name' => ['required', 'string', 'max:'.TransferCounter::NAME_LENGTH]], [
            'name.required' => __('transfer.counter_name_required'),
            'name.max' => __('transfer.name', ['limit' => TransferCounter::NAME_LENGTH]),
        ])['name'];
    }

    private function studio(): RedirectResponse
    {
        return to_route('transfer.studio')->withHeaders(FileTransfers::PRIVATE_HEADERS);
    }
}
