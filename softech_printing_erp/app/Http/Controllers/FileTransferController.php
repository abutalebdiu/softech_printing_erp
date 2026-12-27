<?php

namespace App\Http\Controllers;

use App\FileTransfers;
use App\ShopMenu;
use App\UploadMalwareScanner;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class FileTransferController extends Controller
{
    public function index(Request $request, UploadMalwareScanner $scanner): Response
    {
        $workspace = FileTransfers::workspace($request);
        $canOpenJobs = ShopMenu::access($request, $request->user())['urls']['newJob'] !== null;

        return Inertia::render('TransferStudio', [
            'shop' => FileTransfers::shop($workspace),
            'createUrl' => route('transfer.issue'),
            'issued' => fn () => $this->issued($request, $workspace),
            // The page asks again every few seconds and a silent scanner takes seconds to give up on, so the answer is
            // remembered briefly. Making a link below still asks the scanner itself.
            'available' => fn (): bool => Cache::remember('transfer.scanner-ready', now()->addSeconds(30), fn (): bool => $scanner->available()),
            'sessions' => fn () => FileTransfers::sessions($workspace)->orderByDesc('id')->limit(15)
                ->select(['id', 'state', 'expires_at', 'max_files'])
                ->selectSub(DB::table('files')->selectRaw('count(*)')
                    ->whereColumn('files.tenant_id', 'upload_sessions.tenant_id')
                    ->whereColumn('files.upload_session_id', 'upload_sessions.id'), 'received')->get()
                ->map(fn (object $session): array => [
                    'id' => (int) $session->id,
                    'state' => $session->state === 'active' && now()->gte($session->expires_at) ? 'expired' : $session->state,
                    'expiresAt' => Carbon::parse($session->expires_at)->toIso8601String(),
                    'received' => (int) $session->received,
                    'maxFiles' => (int) $session->max_files,
                    'revokeUrl' => route('transfer.revoke', $session->id),
                ]),
            'files' => fn () => FileTransfers::inbox($workspace)->orderByDesc('files.id')
                ->simplePaginate(12, ['files.id', 'files.original_name', 'files.mime', 'files.size_bytes', 'files.expires_at'])
                ->through(fn (object $file): array => [
                    'id' => (int) $file->id,
                    'name' => $file->original_name,
                    'bytes' => (int) $file->size_bytes,
                    'expiresAt' => Carbon::parse($file->expires_at)->toIso8601String(),
                    'downloadUrl' => route('transfer.download', $file->id),
                    'previewUrl' => str_starts_with($file->mime, 'image/') ? route('transfer.preview', $file->id) : null,
                    'jobUrl' => $canOpenJobs ? route('jobs.create', ['file' => $file->id]) : null,
                ]),
        ])->toResponse($request)->withHeaders(FileTransfers::PRIVATE_HEADERS);
    }

    public function issue(Request $request, UploadMalwareScanner $scanner): RedirectResponse
    {
        $workspace = FileTransfers::workspace($request);
        // A link that cannot take files is worse than no link: the customer would find out only after choosing them.
        if (! $scanner->available()) {
            return to_route('transfer.studio')->withErrors(['scanner' => __('transfer.scanner_down')])->withHeaders(FileTransfers::PRIVATE_HEADERS);
        }
        $issued = FileTransfers::issue($workspace, $request->user()->getKey());
        $request->session()->flash('transfer.link', Crypt::encrypt([
            'tenant' => $workspace->tenant_id,
            'branch' => $workspace->branch_id,
            'link' => $issued,
        ]));

        return to_route('transfer.studio')->withHeaders(FileTransfers::PRIVATE_HEADERS);
    }

    public function revoke(Request $request, int $session): RedirectResponse
    {
        FileTransfers::revoke(FileTransfers::workspace($request), $session, $request->user()->getKey());

        return to_route('transfer.studio')->withHeaders(FileTransfers::PRIVATE_HEADERS);
    }

    public function download(Request $request, int $file): StreamedResponse
    {
        return $this->send($request, $file, false);
    }

    public function preview(Request $request, int $file): StreamedResponse
    {
        return $this->send($request, $file, true);
    }

    private function send(Request $request, int $id, bool $preview): StreamedResponse
    {
        $file = FileTransfers::inbox(FileTransfers::workspace($request))->where('files.id', $id)
            ->first(['files.storage_key', 'files.original_name', 'files.mime']);
        abort_if($file === null || ($preview && ! str_starts_with($file->mime, 'image/')), 404);
        $disk = Storage::disk('transfer');
        abort_unless($disk->exists($file->storage_key), 404);

        return $disk->response($file->storage_key, $file->original_name, [
            ...FileTransfers::PRIVATE_HEADERS,
            'Content-Type' => $file->mime,
            'Content-Security-Policy' => "default-src 'none'; sandbox",
        ], $preview ? 'inline' : 'attachment');
    }

    /** @return array{id: int, url: string, pin: string, expiresAt: string}|null */
    private function issued(Request $request, object $workspace): ?array
    {
        $encrypted = $request->session()->pull('transfer.link');
        if (! is_string($encrypted)) {
            return null;
        }
        try {
            $entry = Crypt::decrypt($encrypted);
        } catch (DecryptException) {
            return null;
        }

        return $entry['tenant'] === $workspace->tenant_id && $entry['branch'] === $workspace->branch_id
            ? $entry['link']
            : null;
    }
}
