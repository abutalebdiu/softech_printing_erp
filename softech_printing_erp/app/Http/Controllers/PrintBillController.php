<?php

namespace App\Http\Controllers;

use App\FileTransfers;
use App\Http\Requests\PrintBillRequest;
use App\PrintBills;
use App\PrintOrders;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

/**
 * Taking money for print orders. The list here is for those who do not open the print orders themselves: it shows
 * tokens, names, pages and money, never the customer's files.
 */
class PrintBillController extends Controller
{
    public function index(Request $request): Response
    {
        $workspace = PrintBills::workspace($request);
        $selected = max(0, $request->integer('order'));

        return Inertia::render('PrintBills', [
            'orders' => function () use ($workspace) {
                $page = PrintBills::unpaid($workspace)->orderByDesc('queue_tokens.id')->simplePaginate(20, [
                    'queue_tokens.id', 'queue_tokens.token_no', 'queue_tokens.customer_name', 'queue_tokens.customer_mobile', 'queue_tokens.created_at',
                ])->withQueryString();
                $ids = $page->getCollection()->pluck('id')->map(fn (mixed $id): int => (int) $id)->all();
                $money = PrintBills::states($workspace, $ids);
                $pages = PrintBills::pageCounts($workspace, $ids);

                return $page->through(fn (object $order): array => [
                    'id' => (int) $order->id,
                    'number' => (int) $order->token_no,
                    'name' => $order->customer_name,
                    'mobile' => $order->customer_mobile,
                    'at' => CarbonImmutable::parse($order->created_at)->toIso8601String(),
                    'pages' => $pages[$order->id] ?? null,
                    'money' => $money[(int) $order->id] ?? null,
                    'openUrl' => route('print-bills.index', ['order' => $order->id]),
                ]);
            },
            'bill' => function () use ($request, $workspace, $selected): ?array {
                if ($selected === 0) {
                    return null;
                }
                $order = PrintOrders::query($workspace)->where('queue_tokens.id', $selected)->first();
                abort_if($order === null, 404);

                return PrintBills::panel($workspace, $request->user(), $order);
            },
        ])->toResponse($request)->withHeaders(FileTransfers::PRIVATE_HEADERS);
    }

    public function post(PrintBillRequest $request, int $order): RedirectResponse
    {
        $workspace = PrintBills::workspace($request);

        return $this->back($request, $order, fn (): int => PrintBills::post($workspace, $request->user(), $order, $request->payment()));
    }

    public function receive(PrintBillRequest $request, int $order): RedirectResponse
    {
        $workspace = PrintBills::workspace($request);

        return $this->back($request, $order, fn () => PrintBills::receive($workspace, $request->user(), $order, $request->payment()));
    }

    /** The page the bill box was on: the print orders, or the list here. */
    public static function backUrl(Request $request, int $order): string
    {
        if ($request->input('from') !== 'orders') {
            return route('print-bills.index', ['order' => $order]);
        }
        $tab = $request->input('tab');

        return route('orders.index', ['tab' => in_array($tab, ['open', 'new', 'ready', 'due', 'done'], true) ? $tab : 'open', 'order' => $order]);
    }

    /**
     * Does it and goes back to the bill box, with the reason shown there when it is refused. The pages send no
     * referrer, so "back" alone would not know where that is.
     *
     * @param  Closure(): mixed  $change
     */
    private function back(Request $request, int $order, Closure $change): RedirectResponse
    {
        $response = redirect()->to(self::backUrl($request, $order))->withHeaders(FileTransfers::PRIVATE_HEADERS);
        try {
            $change();
        } catch (ValidationException $error) {
            return $response->withErrors($error->errors());
        }

        return $response;
    }
}
