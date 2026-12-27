<?php

namespace App\Http\Controllers;

use App\Http\Requests\PrintJobRequest;
use App\Http\Requests\SavePrintRatesRequest;
use App\InvoicePayments;
use App\ListQuery;
use App\PrintCost;
use App\PrintCostAccess;
use App\PrintQuotes;
use App\PrintRateCards;
use App\ShopMenu;
use App\ShopSettings;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class PrintCostController extends Controller
{
    /** The calculator. A job in the address is priced on the server, so the page never holds its own copy of the sums. */
    public function calculator(Request $request): Response
    {
        $workspace = $request->attributes->get('printCostWorkspace');
        $card = $request->attributes->get('printCostRates');
        $input = null;
        $result = null;
        $problems = [];

        if ($card !== null && $request->query('size') !== null) {
            $query = PrintJobRequest::digits($request->query());
            $validator = Validator::make($query, PrintJobRequest::rulesFor($card['rules']), [], __('print_cost.fields'));
            $validator->after(function (\Illuminate\Validation\Validator $validator) use ($card): void {
                if (! $validator->errors()->hasAny(['size', 'gsm', 'color', 'lamination', 'binding'])) {
                    foreach (PrintCost::unavailable($card['rules'], $validator->getData()) as $field => $message) {
                        $validator->errors()->add($field, $message);
                    }
                }
            });
            if ($validator->fails()) {
                $problems = array_map(fn (array $messages): string => $messages[0], $validator->errors()->toArray());
            } else {
                $input = PrintCost::input($validator->validated());
                $result = PrintCost::calculate($card['rules'], $input);
            }
        }

        return Inertia::render('PrintCost', [
            'shop' => $this->shop($workspace), 'rates' => $card === null ? null : ['version' => $card['version'], ...$card['rules']],
            'input' => $input, 'result' => $result, 'problems' => $problems,
            'limits' => ['pages' => PrintCost::MAX_PAGES, 'copies' => PrintCost::MAX_COPIES],
            'submission' => Str::uuid()->toString(), 'calculateUrl' => route('print.cost'), 'saveUrl' => route('print.quotes.store'),
            'nav' => $this->nav($request, $workspace),
        ]);
    }

    public function store(PrintJobRequest $request): RedirectResponse
    {
        $workspace = $request->attributes->get('printCostWorkspace');
        $data = $request->validated();
        $input = PrintCost::input($data);
        try {
            PrintQuotes::create($workspace, $request->user(), $input, $data['submission'], (int) $data['rate_version'], $data['expected_total'], $data['note'] ?? null);
        } catch (ValidationException $error) {
            return redirect(route('print.cost', $this->query($input)))->withErrors($error->errors());
        }

        return to_route('print.quotes')->with('status', __('print_cost.quote_saved'));
    }

    public function quotes(Request $request): Response
    {
        $workspace = $request->attributes->get('printCostWorkspace');
        $canOpenJobs = $this->canOpenJobs($request);
        $term = ListQuery::term($request);
        $order = ListQuery::sort($request, ['date' => 'desc', 'total' => 'desc'], 'date');
        $listing = ListQuery::contains(PrintQuotes::listing($workspace), $term, ['quotes.quote_no', 'quotes.note']);
        if ($order['sort'] === 'total') {
            $listing->orderByRaw(InvoicePayments::minorUnits('quotes.total').' '.$order['dir']);
        }
        $quotes = $listing->orderBy('quotes.id', $order['dir'])->paginate(25)->appends(ListQuery::carried($request, $term, $order))
            ->through(fn (object $quote): array => $this->quoteView($quote, $canOpenJobs));

        return Inertia::render('PrintQuotes', [
            'shop' => $this->shop($workspace), 'quotes' => $quotes, 'query' => ['q' => $term, ...$order], 'nav' => $this->nav($request, $workspace),
        ]);
    }

    /** One saved quote, to read back to a customer or to print for them. */
    public function quote(Request $request, int $quote): Response
    {
        $workspace = $request->attributes->get('printCostWorkspace');
        $record = PrintQuotes::listing($workspace)->where('quotes.id', $quote)->firstOrFail();

        return Inertia::render('PrintQuote', [
            'shop' => $this->shop($workspace), 'letterhead' => ShopSettings::letterhead($workspace),
            'quote' => $this->quoteView($record, $this->canOpenJobs($request)), 'nav' => $this->nav($request, $workspace),
        ]);
    }

    public function rates(Request $request): Response
    {
        $workspace = $request->attributes->get('printCostWorkspace');
        abort_unless(PrintCostAccess::canManage($request->user(), $workspace->tenant_id), 403);
        $card = $request->attributes->get('printCostRates');

        return Inertia::render('PrintRates', [
            'shop' => $this->shop($workspace), 'version' => $card['version'] ?? 0, 'rules' => $card['rules'] ?? null,
            'limits' => [
                'sizes' => PrintCost::SIZES, 'papers' => PrintCost::MAX_PAPERS, 'binding' => PrintCost::MAX_BINDINGS, 'tiers' => PrintCost::MAX_TIERS,
            ],
            'saveUrl' => route('print.rates.save'), 'nav' => $this->nav($request, $workspace),
        ]);
    }

    public function saveRates(SavePrintRatesRequest $request): RedirectResponse
    {
        $workspace = $request->attributes->get('printCostWorkspace');
        abort_unless(PrintCostAccess::canManage($request->user(), $workspace->tenant_id), 403);
        $data = $request->validated();
        try {
            PrintRateCards::save($workspace, $request->user(), $data, (int) $data['version']);
        } catch (ValidationException $error) {
            return redirect(route('print.rates'))->withErrors($error->errors());
        }

        return to_route('print.cost')->with('status', __('print_cost.rates_saved'));
    }

    private function canOpenJobs(Request $request): bool
    {
        return ShopMenu::access($request, $request->user())['urls']['newJob'] !== null;
    }

    /** @return array<string, mixed> */
    private function quoteView(object $quote, bool $canOpenJobs): array
    {
        return [
            'id' => (int) $quote->id, 'number' => $quote->quote_no, 'note' => $quote->note, 'total' => $quote->total,
            'created' => Carbon::parse($quote->created_at, 'UTC')->toIso8601String(), 'author' => $quote->author,
            'snapshot' => json_decode($quote->totals_snapshot, true, flags: JSON_THROW_ON_ERROR),
            'url' => route('print.quotes.show', $quote->id),
            'jobUrl' => $canOpenJobs ? route('jobs.create', ['quote' => $quote->id]) : null,
        ];
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, string>
     */
    private function query(array $input): array
    {
        return [...array_map(fn (mixed $value): string => is_bool($value) ? ($value ? '1' : '0') : (string) $value, array_filter($input, fn (mixed $value): bool => $value !== null))];
    }

    /** @return array{calculator: string, quotes: string, rates: ?string} */
    private function nav(Request $request, object $workspace): array
    {
        return [
            'calculator' => route('print.cost'), 'quotes' => route('print.quotes'),
            'rates' => PrintCostAccess::canManage($request->user(), $workspace->tenant_id) ? route('print.rates') : null,
        ];
    }

    private function shop(object $workspace): array
    {
        return ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en, 'branch_bn' => $workspace->branch_bn, 'branch_en' => $workspace->branch_en];
    }
}
