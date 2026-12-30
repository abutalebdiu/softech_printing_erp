<?php

namespace App\Http\Controllers;

use App\CustomerProfiles;
use App\FileTransfers;
use App\PrintAgents;
use App\PrintOrders;
use App\TransferCounter;
use App\UploadMalwareScanner;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

/** What a customer sees without an account: a temporary link with a PIN, or the counter QR with today's code. */
class TransferUploadController extends Controller
{
    /** A sent picture is kept as it is and only its header is read, so this leaves room for a phone's 64-megapixel mode. */
    private const MAX_IMAGE_PIXELS = 65_000_000;

    private const MAX_IMAGE_SIDE = 12_000;

    public function show(Request $request, string $token, UploadMalwareScanner $scanner): Response
    {
        $session = $request->hasValidSignature() ? FileTransfers::intake($token) : null;
        $remaining = $session === null ? 0 : max(0, $session->max_files - FileTransfers::received($session)->count());

        return $this->page($request, $scanner, $session, $remaining, [
            'action' => $session === null ? null : $request->fullUrl(),
            'received' => $session !== null && $request->session()->pull('transfer.received') === $session->id,
            'counter' => false,
            'counterName' => null,
            'orders' => false,
            'colour' => false,
            'ticket' => null,
        ]);
    }

    public function store(Request $request, string $token, UploadMalwareScanner $scanner): RedirectResponse
    {
        abort_unless($request->hasValidSignature(), 410);
        $session = FileTransfers::intake($token);
        abort_if($session === null, 410);

        try {
            $this->plainDigits($request, 'upload_pin');
            $identity = $request->validate([
                'upload_pin' => ['required', 'string', 'digits:'.FileTransfers::PIN_DIGITS],
                'batch' => ['required', 'string', 'regex:/\A[a-f0-9]{32}\z/'],
            ], ['upload_pin.required' => __('transfer.pin'), 'upload_pin.digits' => __('transfer.pin')]);
            if (! Hash::check($identity['upload_pin'], $session->pin_hash)) {
                throw ValidationException::withMessages(['upload_pin' => __('transfer.wrong_pin')]);
            }

            if (! FileTransfers::duplicate($session, $identity['batch'])) {
                $documents = $this->documents($request);
                FileTransfers::checkCapacity($session, count($documents));
                $this->inspect($documents, $scanner);
                FileTransfers::save($session, fn (): ?object => FileTransfers::intake($token), $identity['batch'], $documents);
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

        return $this->switchLanguage($request, $request->fullUrl());
    }

    public function counter(Request $request, string $token, UploadMalwareScanner $scanner): Response
    {
        $counter = TransferCounter::intake($token);
        $remaining = $counter === null ? 0
            : max(0, min(FileTransfers::MAX_FILES, TransferCounter::DAILY_FILES - TransferCounter::receivedToday($counter)));
        // The token of the order just sent, shown once, on the page of the counter it went through.
        $ticket = $request->session()->pull('transfer.ticket');
        $orders = $counter !== null && PrintOrders::takenBy($counter);

        return $this->page($request, $scanner, $counter, $remaining, [
            'action' => $counter === null ? null : $request->url(),
            'received' => $counter !== null && $request->session()->pull('transfer.counter_received') === $counter->id,
            'counter' => true,
            'counterName' => $counter?->name,
            'orders' => $orders,
            'colour' => $orders && PrintAgents::printsColour($counter),
            'ticket' => $counter !== null && ($ticket['counter'] ?? null) === $counter->id ? $ticket['order'] : null,
        ]);
    }

    public function sendToCounter(Request $request, string $token, UploadMalwareScanner $scanner): Response
    {
        $counter = TransferCounter::intake($token);
        // Staff may have switched the QR off or replaced it while the customer was choosing files: answer with the
        // page that says so (410), in the customer's language, rather than a bare error.
        if ($counter === null) {
            return $this->counter($request, $token, $scanner);
        }

        try {
            $this->plainDigits($request, 'upload_code');
            $name = $request->input('customer_name');
            if (is_string($name)) {
                $request->merge(['customer_name' => TransferCounter::cleanName($name) ?: null]);
            }
            $mobile = $request->input('customer_mobile');
            if (is_string($mobile)) {
                $request->merge(['customer_mobile' => CustomerProfiles::normalizePhone($mobile) ?: null]);
            }
            $identity = $request->validate([
                'upload_code' => ['required', 'string', 'digits:'.FileTransfers::PIN_DIGITS],
                'batch' => ['required', 'string', 'regex:/\A[a-f0-9]{32}\z/'],
                'customer_name' => ['required', 'string', 'max:'.TransferCounter::NAME_LENGTH],
                'customer_mobile' => ['nullable', 'string', 'regex:'.CustomerProfiles::PHONE_PATTERN],
            ], [
                'upload_code.required' => __('transfer.code'),
                'upload_code.digits' => __('transfer.code'),
                'customer_name.required' => __('transfer.name_required'),
                'customer_name.max' => __('transfer.name', ['limit' => TransferCounter::NAME_LENGTH]),
                'customer_mobile.regex' => __('customers.phone_format'),
            ]);
            $address = TransferCounter::address($request);
            // Nothing below, the scanner included, is done for someone who does not know today's code.
            TransferCounter::checkCode($counter, $address, $identity['upload_code']);

            $inbox = TransferCounter::openInbox($counter);
            $orders = PrintOrders::takenBy($counter);
            if (! FileTransfers::duplicate($inbox, $identity['batch'])) {
                $documents = $this->documents($request);
                $choices = $orders ? $this->choices($request, count($documents)) : [];
                FileTransfers::checkCapacity($inbox, count($documents));
                TransferCounter::withinShare($counter, $address, count($documents), function () use ($token, $scanner, $inbox, $identity, $documents, $counter, $orders, $choices, $address): void {
                    $this->inspect($documents, $scanner);
                    FileTransfers::save(
                        $inbox,
                        fn (): ?object => TransferCounter::intake($token) === null ? null : $inbox,
                        $identity['batch'],
                        $documents,
                        array_filter(['customer' => $identity['customer_name'], 'mobile' => $identity['customer_mobile'] ?? null]),
                        $orders ? fn (array $files) => PrintOrders::issue($counter, $identity['customer_name'], $identity['customer_mobile'] ?? null, $files, $choices, $address) : null,
                    );
                });
            }
            // A send that was repeated is shown the token it was given the first time.
            $ticket = $orders ? PrintOrders::ticket($inbox, $identity['batch']) : null;
            if ($ticket !== null) {
                $request->session()->flash('transfer.ticket', ['counter' => $counter->id, 'order' => $ticket]);
            }
        } catch (ValidationException $exception) {
            throw $exception->redirectTo($request->url());
        }

        return redirect()->to($request->url(), 303)->with('transfer.counter_received', $counter->id)
            ->withHeaders(FileTransfers::PRIVATE_HEADERS);
    }

    public function counterLanguage(Request $request, string $token): RedirectResponse
    {
        abort_if(TransferCounter::intake($token) === null, 410);

        return $this->switchLanguage($request, $request->url());
    }

    /**
     * @param  object|null  $context  the link or counter that takes files; null when there is none, which answers 410
     * @param  array{action: ?string, received: bool, counter: bool, counterName: ?string, orders: bool, colour: bool, ticket: ?array{number: int, files: int, at: string}}  $props
     */
    private function page(Request $request, UploadMalwareScanner $scanner, ?object $context, int $remaining, array $props): Response
    {
        $limits = FileTransfers::limits();
        $response = Inertia::render('TransferUpload', [
            ...$props,
            'shop' => $context === null ? null : FileTransfers::shop($context),
            'remaining' => $remaining,
            'maxMiB' => $limits['file'],
            'maxTotalMiB' => $limits['total'],
            'available' => $remaining > 0 && $scanner->available(),
        ])->toResponse($request);
        $response->headers->add(FileTransfers::PRIVATE_HEADERS);
        if ($context === null) {
            $response->setStatusCode(410);
        }

        return $response;
    }

    private function switchLanguage(Request $request, string $page): RedirectResponse
    {
        $locale = $request->validate(['locale' => ['required', 'in:bn,en']])['locale'];
        $request->user()?->forceFill(['locale' => $locale])->save();
        Cookie::queue('app_locale', $locale, 525600);

        return redirect()->to($page, 303)->withHeaders(FileTransfers::PRIVATE_HEADERS);
    }

    /** A PIN or code typed with Bangla digits is read as the same number. */
    private function plainDigits(Request $request, string $field): void
    {
        $value = $request->input($field);
        if (is_string($value)) {
            $request->merge([$field => strtr($value, [
                '০' => '0', '১' => '1', '২' => '2', '৩' => '3', '৪' => '4',
                '৫' => '5', '৬' => '6', '৭' => '7', '৮' => '8', '৯' => '9',
            ])]);
        }
    }

    /** @return list<UploadedFile> */
    private function documents(Request $request): array
    {
        return $request->validate([
            'documents' => ['required', 'array', 'list', 'min:1', 'max:'.FileTransfers::MAX_FILES],
            'documents.*' => ['bail', 'required', 'file', 'max:'.(1024 * FileTransfers::MAX_MIB),
                'mimetypes:'.implode(',', array_keys(FileTransfers::MIMES))],
        ], [
            'documents.required' => __('transfer.files'),
            'documents.max' => __('transfer.capacity'),
            'documents.*.mimetypes' => __('transfer.type'),
            'documents.*.max' => __('transfer.size', ['limit' => FileTransfers::MAX_MIB]),
        ])['documents'];
    }

    /**
     * Colour and copies the customer chose for each file of a print order, in the order of the files. None when the
     * page sent none, as one opened before the counter was set to print orders does.
     *
     * @return list<array{colour: bool|int|string, copies: int|string}>
     */
    private function choices(Request $request, int $files): array
    {
        $copies = __('orders.copies', ['max' => PrintOrders::MAX_COPIES]);

        return $request->validate([
            'print' => ['nullable', 'array', 'list', 'size:'.$files],
            'print.*.colour' => ['required', 'boolean'],
            'print.*.copies' => ['required', 'integer', 'between:1,'.PrintOrders::MAX_COPIES],
        ], [
            'print.array' => __('orders.choices'),
            'print.list' => __('orders.choices'),
            'print.size' => __('orders.choices'),
            'print.*.colour.required' => __('orders.choices'),
            'print.*.colour.boolean' => __('orders.choices'),
            'print.*.copies.required' => $copies,
            'print.*.copies.integer' => $copies,
            'print.*.copies.between' => $copies,
        ])['print'] ?? [];
    }

    /**
     * Every file is looked at before any is saved.
     *
     * @param  list<UploadedFile>  $documents
     */
    private function inspect(array $documents, UploadMalwareScanner $scanner): void
    {
        foreach ($documents as $document) {
            $mime = $document->getMimeType();
            if (str_starts_with($mime, 'image/')) {
                $size = @getimagesize($document->getPathname());
                if ($size === false || $size['mime'] !== $mime || max($size[0], $size[1]) > self::MAX_IMAGE_SIDE || $size[0] * $size[1] > self::MAX_IMAGE_PIXELS) {
                    throw ValidationException::withMessages(['documents' => __('transfer.image')]);
                }
            }

            if (! UploadMalwareScanner::required()) {
                continue;
            }
            $verdict = $scanner->scan($document);
            if ($verdict !== true) {
                throw ValidationException::withMessages(['documents' => __($verdict === false ? 'transfer.rejected' : 'transfer.scanner')]);
            }
        }
    }
}
