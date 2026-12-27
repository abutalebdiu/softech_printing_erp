<?php

namespace App\Http\Controllers;

use App\FileTransfers;
use App\UploadMalwareScanner;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

class TransferUploadController extends Controller
{
    public function show(Request $request, string $token, UploadMalwareScanner $scanner): Response
    {
        $session = $request->hasValidSignature() ? FileTransfers::intake($token) : null;
        $remaining = $session === null ? 0 : max(0, $session->max_files - FileTransfers::received($session)->count());
        $response = Inertia::render('TransferUpload', [
            'shop' => $session === null ? null : FileTransfers::shop($session),
            'action' => $session === null ? null : $request->fullUrl(),
            'remaining' => $remaining,
            'maxMiB' => FileTransfers::MAX_MIB,
            'received' => $session !== null && $request->session()->pull('transfer.received') === $session->id,
            'available' => $remaining > 0 && $scanner->available(),
        ])->toResponse($request);
        $response->headers->add(FileTransfers::PRIVATE_HEADERS);
        if ($session === null) {
            $response->setStatusCode(410);
        }

        return $response;
    }

    public function store(Request $request, string $token, UploadMalwareScanner $scanner): RedirectResponse
    {
        abort_unless($request->hasValidSignature(), 410);
        $session = FileTransfers::intake($token);
        abort_if($session === null, 410);

        try {
            $pin = $request->input('upload_pin');
            if (is_string($pin)) {
                $request->merge(['upload_pin' => strtr($pin, [
                    '০' => '0', '১' => '1', '২' => '2', '৩' => '3', '৪' => '4',
                    '৫' => '5', '৬' => '6', '৭' => '7', '৮' => '8', '৯' => '9',
                ])]);
            }
            $identity = $request->validate([
                'upload_pin' => ['required', 'string', 'regex:/\A[0-9]{6}\z/'],
                'batch' => ['required', 'string', 'regex:/\A[a-f0-9]{32}\z/'],
            ], ['upload_pin.required' => __('transfer.pin'), 'upload_pin.regex' => __('transfer.pin')]);
            if (! Hash::check($identity['upload_pin'], $session->pin_hash)) {
                throw ValidationException::withMessages(['upload_pin' => __('transfer.wrong_pin')]);
            }

            if (! FileTransfers::duplicate($session, $identity['batch'])) {
                $input = $request->validate([
                    'documents' => ['required', 'array', 'list', 'min:1', 'max:'.FileTransfers::MAX_FILES],
                    'documents.*' => ['bail', 'required', 'file', 'max:'.(1024 * FileTransfers::MAX_MIB),
                        'mimetypes:'.implode(',', array_keys(FileTransfers::MIMES))],
                ], [
                    'documents.required' => __('transfer.files'),
                    'documents.max' => __('transfer.capacity'),
                    'documents.*.mimetypes' => __('transfer.type'),
                    'documents.*.max' => __('transfer.size', ['limit' => FileTransfers::MAX_MIB]),
                ]);
                FileTransfers::checkCapacity($session, count($input['documents']));
                foreach ($input['documents'] as $document) {
                    $this->inspect($document, $scanner);
                }
                FileTransfers::save($token, $session, $identity['batch'], $input['documents']);
            }
        } catch (ValidationException $exception) {
            throw $exception->redirectTo($request->fullUrl());
        }

        return redirect()->to($request->fullUrl(), 303)->with('transfer.received', $session->id)
            ->withHeaders(FileTransfers::PRIVATE_HEADERS);
    }

    public function language(Request $request): RedirectResponse
    {
        abort_unless($request->hasValidSignature(), 410);
        $locale = $request->validate(['locale' => ['required', 'in:bn,en']])['locale'];
        $request->user()?->forceFill(['locale' => $locale])->save();
        Cookie::queue('app_locale', $locale, 525600);

        return redirect()->to($request->fullUrl(), 303)->withHeaders(FileTransfers::PRIVATE_HEADERS);
    }

    private function inspect(UploadedFile $document, UploadMalwareScanner $scanner): void
    {
        $mime = $document->getMimeType();
        if (str_starts_with($mime, 'image/')) {
            $size = @getimagesize($document->getPathname());
            if ($size === false || $size['mime'] !== $mime || max($size[0], $size[1]) > 12_000 || $size[0] * $size[1] > 32_000_000) {
                throw ValidationException::withMessages(['documents' => __('transfer.image')]);
            }
        }

        $verdict = $scanner->scan($document);
        if ($verdict !== true) {
            throw ValidationException::withMessages(['documents' => __($verdict === false ? 'transfer.rejected' : 'transfer.scanner')]);
        }
    }
}
