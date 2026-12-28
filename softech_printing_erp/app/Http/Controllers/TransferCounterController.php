<?php

namespace App\Http\Controllers;

use App\FileTransfers;
use App\TransferCounter;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

/** The staff side of the counter QR; FileTransferController shows it on the studio page. */
class TransferCounterController extends Controller
{
    public function store(Request $request): RedirectResponse
    {
        TransferCounter::create($this->manager($request), $request->user()->getKey());

        return $this->studio();
    }

    public function replace(Request $request): RedirectResponse
    {
        TransferCounter::replace($this->manager($request), $request->user()->getKey());

        return $this->studio();
    }

    public function state(Request $request): RedirectResponse
    {
        $workspace = $this->manager($request);
        $active = $request->validate(['active' => ['required', 'boolean']])['active'];
        TransferCounter::setActive($workspace, (bool) $active, $request->user()->getKey());

        return $this->studio();
    }

    /** Anyone who can use the counter may change today's code. */
    public function code(Request $request): RedirectResponse
    {
        TransferCounter::changeCode(FileTransfers::workspace($request), $request->user()->getKey());

        return $this->studio();
    }

    public function poster(Request $request): Response
    {
        $workspace = FileTransfers::workspace($request);
        $counter = TransferCounter::of($workspace);
        $url = $counter?->state === 'active' ? TransferCounter::url($counter) : null;
        if ($url === null) {
            return $this->studio();
        }

        // Today's code is deliberately not given to this page: a printed code would be no code at all.
        return Inertia::render('TransferPoster', [
            'shop' => FileTransfers::shop($workspace),
            'url' => $url,
            'localOnly' => TransferCounter::localOnly($request->getHost()),
            'studioUrl' => route('transfer.studio'),
            'maxMiB' => FileTransfers::MAX_MIB,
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

    private function studio(): RedirectResponse
    {
        return to_route('transfer.studio')->withHeaders(FileTransfers::PRIVATE_HEADERS);
    }
}
