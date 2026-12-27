<?php

namespace App\Http\Controllers;

use App\Cashbook;
use App\Http\Requests\PostShopExpenseRequest;
use App\Http\Requests\ReversalReasonRequest;
use App\InvoicePayments;
use App\ListQuery;
use App\Money;
use App\ShopExpenses;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class ShopExpenseController extends Controller
{
    public function index(Request $request): Response
    {
        $workspace = $this->expenseWorkspace($request);
        $term = ListQuery::term($request);
        $order = ListQuery::sort($request, ['date' => 'desc', 'amount' => 'desc'], 'date');
        $listing = ShopExpenses::listing($workspace->tenant_id)->where('expenses.branch_id', $workspace->branch_id);
        ListQuery::contains($listing, $term, ['expenses.description', 'accounts.name_bn', 'accounts.name_en']);
        if ($order['sort'] === 'amount') {
            // Amounts are text on SQLite, so they are compared as whole poisha.
            $listing->orderByRaw(InvoicePayments::minorUnits('expenses.amount').' '.$order['dir'])->orderByDesc('expenses.id');
        } else {
            $listing->orderBy('expenses.expense_date', $order['dir'])->orderBy('expenses.id', $order['dir']);
        }
        $records = $listing->paginate(25)
            ->appends(ListQuery::carried($request, $term, $order))
            ->through(fn (object $row): array => [
                'number' => ShopExpenses::number($row->id), 'category' => ['name_bn' => $row->name_bn, 'name_en' => $row->name_en],
                'description' => $row->description, 'date' => $row->expense_date, 'method' => $row->method,
                'amount' => Money::decimal((string) $row->amount), 'reversalReason' => $row->reversal_reason,
                'reverseUrl' => $row->state === 'posted' ? route('expenses.reverse.form', $row->id) : null,
            ]);

        return Inertia::render('ShopExpenses', [
            'shop' => $this->shop($workspace), 'records' => $records, 'query' => ['q' => $term, ...$order],
            'createUrl' => route('expenses.create'), 'cashbookUrl' => route('cashbook.index'),
        ]);
    }

    public function create(Request $request): Response
    {
        $workspace = $this->expenseWorkspace($request);
        $categories = [];
        foreach (ShopExpenses::ACCOUNTS as $code => $category) {
            $categories[] = ['code' => (string) $code, 'name_bn' => $category['name_bn'], 'name_en' => $category['name_en']];
        }

        return Inertia::render('ShopExpenseForm', [
            'shop' => $this->shop($workspace), 'today' => Cashbook::today(), 'branchId' => (int) $workspace->branch_id,
            'submission' => Str::uuid()->toString(), 'categories' => $categories,
            'postUrl' => route('expenses.post'), 'indexUrl' => route('expenses.index'),
        ]);
    }

    public function post(PostShopExpenseRequest $request): RedirectResponse
    {
        try {
            $expense = ShopExpenses::post($request->attributes->get('salesWorkspace'), $request->user(), $request->validated());
        } catch (ValidationException $error) {
            return to_route('expenses.create')->withErrors($error->errors());
        }

        return to_route('expenses.index')->with('status', __('shop_expenses.posted', ['number' => ShopExpenses::number($expense)]));
    }

    public function reverseForm(Request $request, int $expense): Response|RedirectResponse
    {
        $workspace = $this->expenseWorkspace($request);
        $record = ShopExpenses::listing($workspace->tenant_id)->where('expenses.branch_id', $workspace->branch_id)
            ->where('expenses.id', $expense)->firstOrFail();
        if ($record->state !== 'posted') {
            return to_route('expenses.index');
        }

        return Inertia::render('ShopExpenseReverse', [
            'shop' => $this->shop($workspace), 'number' => ShopExpenses::number($expense), 'description' => $record->description,
            'date' => $record->expense_date, 'method' => $record->method, 'amount' => Money::decimal((string) $record->amount),
            'indexUrl' => route('expenses.index'), 'postUrl' => route('expenses.reverse.post', $expense),
        ]);
    }

    public function reverse(ReversalReasonRequest $request, int $expense): RedirectResponse
    {
        try {
            ShopExpenses::reverse($request->attributes->get('salesWorkspace'), $request->user(), $expense, $request->validated('reason'));
        } catch (ValidationException $error) {
            return to_route('expenses.reverse.form', $expense)->withErrors($error->errors());
        }

        return to_route('expenses.index')->with('status', __('shop_expenses.reversed', ['number' => ShopExpenses::number($expense)]));
    }

    public function cashbook(Request $request): Response|RedirectResponse
    {
        $workspace = $request->attributes->get('salesWorkspace');
        $today = Cashbook::today();
        $date = $request->query('date', $today);
        $validator = Validator::make(['date' => $date], ['date' => ['required', 'date_format:Y-m-d', 'after_or_equal:1000-01-01', 'before_or_equal:'.$today]], [], __('shop_expenses.fields'));
        if ($validator->fails()) {
            return to_route('cashbook.index')->withErrors($validator);
        }

        return Inertia::render('Cashbook', [
            'shop' => $this->shop($workspace), 'date' => $date, 'today' => $today, 'indexUrl' => route('cashbook.index'),
            'expensesUrl' => ShopExpenses::canManage($request->user(), $workspace->tenant_id) ? route('expenses.index') : null,
            'shiftsUrl' => route('cash-shifts.index', ['date' => $date]),
            ...Cashbook::day($workspace, $date),
        ]);
    }

    private function expenseWorkspace(Request $request): object
    {
        $workspace = $request->attributes->get('salesWorkspace');
        abort_unless(ShopExpenses::canManage($request->user(), $workspace->tenant_id), 403);

        return $workspace;
    }

    private function shop(object $workspace): array
    {
        return ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en, 'branch_bn' => $workspace->branch_bn, 'branch_en' => $workspace->branch_en];
    }
}
