<?php

namespace App;

use App\Models\User;
use Illuminate\Http\Request;

/**
 * The pages the signed-in person may open in the selected shop, as URLs for the shop menu.
 *
 * Every shop page shows the same menu, so this is worked out once per request and shared with all of them.
 * A URL is sent only for a page the person's role, the shop's plan and the page's own rules allow. The menu
 * only hides what is not allowed; every route still checks access by itself.
 */
final class ShopMenu
{
    private const REQUEST_KEY = 'shop_menu_access';

    /**
     * What the menu may show for this request, or null when the person is not in a shop context at all: not signed
     * in, not verified, not active, on the platform's own pages, or on a public page (such as the free tools) that
     * looks the same whether or not someone is signed in.
     *
     * @return array{heading: array{bn: string, en: string}|null, urls: array<string, string|null>}|null
     */
    public static function shared(Request $request): ?array
    {
        $user = $request->user();
        $signedInPage = in_array('auth', $request->route()?->gatherMiddleware() ?? [], true);
        if ($user === null || ! $signedInPage || ! $user->hasVerifiedEmail() || $user->status !== 'active' || $request->routeIs('admin.*')) {
            return null;
        }

        $access = self::access($request, $user);
        $workspace = $access['workspace'];

        return [
            'heading' => $workspace === null ? null : [
                'bn' => $workspace->name_bn.' · '.$workspace->branch_bn,
                'en' => ($workspace->name_en ?? $workspace->name_bn).' · '.($workspace->branch_en ?? $workspace->branch_bn),
            ],
            'urls' => $access['urls'],
        ];
    }

    /**
     * The selected shop and branch and what the person may do there. The dashboard reads the same result, so
     * the menu and the dashboard cannot disagree.
     *
     * @return array{workspace: object|null, isOwner: bool, salesRole: bool, canWorkOnJobs: bool, hasPlan: bool, urls: array<string, string|null>}
     */
    public static function access(Request $request, User $user): array
    {
        $known = $request->attributes->get(self::REQUEST_KEY);
        if (is_array($known)) {
            return $known;
        }

        $workspace = WorkspaceAccess::selected($request);
        $isOwner = $workspace !== null && WorkspaceAccess::ownedShops($user)->where('tenants.id', $workspace->tenant_id)->exists();
        $term = $workspace === null ? null : SubscriptionAccess::effective($workspace->tenant_id);
        $has = fn (string $module): bool => SubscriptionAccess::hasModule($term, $module);
        $hasManagement = $workspace !== null && ($isOwner || TenantRoles::allows($user, $workspace->tenant_id, TenantRoles::VIEW_BRANCHES)) && $has('M02');
        $hasCustomers = $has('M12');
        $documentRole = $workspace !== null
            && ($has('M03') || $has('M04') || $has('M18') || $has('M05') || $has('M06') || $has('M10') || $has('M20') || $has('M07') || $has('M11') || $hasCustomers || $has('M14') || $has('M08'))
            && TenantRoles::canUseDocumentTools($user, $workspace->tenant_id);
        $canManagePrices = $workspace !== null && $has('M23') && PrintCostAccess::canManage($user, $workspace->tenant_id);
        $canQuote = $canManagePrices || ($workspace !== null && $has('M23') && PrintCostAccess::canQuote($user, $workspace->tenant_id));
        $salesRole = $workspace !== null && SalesInvoices::canAccess($user, $workspace->tenant_id, $term);
        // Billing is open to operators too. Asked only when the sales check said no, so owners and sales staff cost no more.
        $takesMoney = $salesRole || ($workspace !== null && SalesInvoices::canTakeMoney($user, $workspace->tenant_id, $term));
        $canManageSales = $salesRole && ShopExpenses::canManage($user, $workspace->tenant_id);
        // A shop whose plan has run out keeps the links to what it can still read.
        $readsSales = $salesRole || ($workspace !== null && $term === null && SalesInvoices::canReadAfterExpiry($user, $workspace->tenant_id));
        $voterSlipAccess = $workspace !== null && VoterSlips::authorization($workspace->tenant_id) !== null && VoterSlips::canUse($user, $workspace->tenant_id);
        $canWorkOnJobs = $hasCustomers && $documentRole;
        $tool = fn (string $module, string $route): ?string => $has($module) && $documentRole ? route($route) : null;

        $access = [
            'workspace' => $workspace,
            'isOwner' => $isOwner,
            'salesRole' => $salesRole,
            'canWorkOnJobs' => $canWorkOnJobs,
            'hasPlan' => $term !== null,
            'urls' => [
                'today' => route('dashboard'),
                'photoStudio' => $tool('M03', 'photo.studio'),
                'photoResize' => $tool('M18', 'photo-resize.studio'),
                'signatureResize' => $tool('M18', 'signature-resize.studio'),
                'idCopy' => $tool('M04', 'id-copy.studio'),
                'scanner' => $tool('M05', 'scanner.studio'),
                'pdfTools' => $tool('M06', 'pdf.studio'),
                'codes' => $tool('M10', 'codes.studio'),
                'banglaTools' => $tool('M20', 'bangla.studio'),
                'cvBuilder' => $tool('M07', 'cv.studio'),
                'voterSlip' => $voterSlipAccess ? route('voter-slips.show') : null,
                'newJob' => $canWorkOnJobs ? route('jobs.create') : null,
                'jobs' => $canWorkOnJobs ? route('jobs.index') : null,
                'fileTransfer' => $tool('M11', 'transfer.studio'),
                'printOrders' => $has('M14') ? $tool('M11', 'orders.index') : null,
                // For those who take money but do not open the print orders themselves (cashier, accountant); the others
                // see it there. Worked out from what is already known, so that no page costs another query.
                'printDues' => $has('M11') && $has('M14') && $salesRole && ! $documentRole ? route('print-bills.index') : null,
                'printers' => $tool('M14', 'printers.index'),
                'printCost' => $canQuote ? route('print.cost') : null,
                'printQuotes' => $canQuote ? route('print.quotes') : null,
                'printPrices' => $canManagePrices ? route('print.rates') : null,
                'templates' => $tool('M08', 'templates.index'),
                'customers' => $tool('M12', 'customers.index'),
                'counter' => $takesMoney ? route('invoices.counter') : null,
                'invoices' => $takesMoney || $readsSales ? route('invoices.index') : null,
                'expenses' => $canManageSales ? route('expenses.index') : null,
                'cashbook' => $salesRole ? route('cashbook.index') : null,
                'cashShifts' => $salesRole ? route('cash-shifts.index') : null,
                'bankReconciliation' => $canManageSales ? route('bank-reconciliation.index') : null,
                'inventory' => $canManageSales ? route('inventory.stock') : null,
                'salesReport' => $readsSales ? route('reports.sales') : null,
                'duesReport' => $readsSales ? route('reports.dues') : null,
                'incomeExpense' => $canManageSales ? route('reports.income-expense') : null,
                'management' => $hasManagement ? route('manage.branches.index', $workspace->slug) : null,
                'shopSettings' => $hasManagement && $isOwner ? route('manage.settings.edit', $workspace->slug) : null,
                'catalog' => $isOwner && $hasManagement ? CatalogEntity::Category->url('index', $workspace->slug) : null,
                'subscription' => $isOwner ? route('subscription.show') : null,
                'support' => $isOwner ? route('support.index', $workspace->slug) : null,
                'newShop' => route('shops.register'),
                'platformHome' => $user->canReviewShops() || $user->canManagePlans() || $user->canReviewBilling() ? route('admin.home') : null,
                'platformShops' => $user->canReviewShops() ? route('admin.shops.index') : null,
                'platformPlans' => $user->canManagePlans() ? route('admin.plans.index') : null,
                'platformBilling' => $user->canReviewBilling() ? route('admin.billing.index') : null,
            ],
        ];
        $request->attributes->set(self::REQUEST_KEY, $access);

        return $access;
    }
}
