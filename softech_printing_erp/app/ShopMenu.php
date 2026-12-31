<?php

namespace App;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * The pages the signed-in person may open in the selected shop, as URLs for the shop menu.
 *
 * Every shop page shows the same menu, so this is worked out once per request and shared with all of them.
 * A URL is sent only for a page the person's role, the shop's plan and the page's own rules allow. The menu
 * only hides what is not allowed; every route still checks access by itself. The platform's own pages carry the
 * same menu, so there is one menu wherever a person is.
 */
final class ShopMenu
{
    private const REQUEST_KEY = 'shop_menu_access';

    /**
     * What the menu may show for this request, or null when there is to be none: not signed in, not verified, not
     * active, waiting for approval, at the platform's two-step check, or on a public page (such as the free tools) that
     * looks the same whether or not someone is signed in.
     *
     * @return array{heading: array{bn: string, en: string}|null, plan: array{state: string, daysLeft: int, url: string}|null, urls: array<string, string|null>}|null
     */
    public static function shared(Request $request): ?array
    {
        $user = $request->user();
        $signedInPage = in_array('auth', $request->route()?->gatherMiddleware() ?? [], true);
        if ($user === null || ! $signedInPage || ! $user->hasVerifiedEmail() || $user->status !== 'active' || $user->isAwaitingApproval()
            || $request->routeIs('admin.two-factor.*')) {
            return null;
        }

        $access = self::access($request, $user);
        $workspace = $access['workspace'];

        return [
            'heading' => $workspace === null ? null : [
                'bn' => $workspace->name_bn.' · '.$workspace->branch_bn,
                'en' => ($workspace->name_en ?? $workspace->name_bn).' · '.($workspace->branch_en ?? $workspace->branch_bn),
            ],
            'plan' => $access['plan'],
            'urls' => $access['urls'],
        ];
    }

    /**
     * Someone who runs the platform and belongs to no shop: there is no shop's first page for them, so the
     * platform's dashboard is where they start.
     */
    public static function platformOnly(User $user): bool
    {
        return ($user->canReviewShops() || $user->canManagePlans() || $user->canReviewBilling())
            && ! DB::table('memberships')->where('user_id', $user->getKey())->exists();
    }

    /**
     * The selected shop and branch and what the person may do there. The dashboard reads the same result, so
     * the menu and the dashboard cannot disagree.
     *
     * @return array{workspace: object|null, isOwner: bool, salesRole: bool, canWorkOnJobs: bool, hasPlan: bool, plan: array{state: string, daysLeft: int, url: string}|null, urls: array<string, string|null>}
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
            && ($has('M03') || $has('M04') || $has('M18') || $has('M05') || $has('M06') || $has('M10') || $has('M20') || $has('M07') || $has('M11') || $hasCustomers || $has('M14') || $has('M08') || $has('M24'))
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
            // The owner sees how long the package lasts, with the way to buy more. Worked out from the term already read.
            'plan' => ! $isOwner ? null : [
                'state' => $term?->state ?? 'none',
                'daysLeft' => $term === null ? 0 : SubscriptionAccess::daysLeft($term),
                'url' => route('subscription.billing.show', $workspace->slug),
            ],
            'urls' => [
                'today' => $workspace === null && self::platformOnly($user) ? null : route('dashboard'),
                'photoStudio' => $tool('M03', 'photo.studio'),
                'photoResize' => $tool('M18', 'photo-resize.studio'),
                'signatureResize' => $tool('M18', 'signature-resize.studio'),
                'idCopy' => $tool('M04', 'id-copy.studio'),
                'scanner' => $tool('M05', 'scanner.studio'),
                'pdfTools' => $tool('M06', 'pdf.studio'),
                'codes' => $tool('M10', 'codes.studio'),
                'banglaTools' => $tool('M20', 'bangla.studio'),
                'cvBuilder' => $tool('M07', 'cv.studio'),
                'pdfForm' => $tool(DeskTool::PdfForm->module(), DeskTool::PdfForm->route()),
                'ageCalculator' => $tool(DeskTool::AgeCalculator->module(), DeskTool::AgeCalculator->route()),
                'bulkCards' => $tool(DeskTool::BulkCards->module(), DeskTool::BulkCards->route()),
                'memoBook' => $tool(DeskTool::MemoBook->module(), DeskTool::MemoBook->route()),
                'photoSheet' => $tool(DeskTool::PhotoSheet->module(), DeskTool::PhotoSheet->route()),
                'cardSheet' => $tool(DeskTool::CardSheet->module(), DeskTool::CardSheet->route()),
                'booklet' => $tool(DeskTool::Booklet->module(), DeskTool::Booklet->route()),
                'poster' => $tool(DeskTool::Poster->module(), DeskTool::Poster->route()),
                'voterLists' => $voterSlipAccess ? route('voter-slips.lists.index') : null,
                'voterCentres' => $voterSlipAccess ? route('voter-slips.centres.index') : null,
                'voterCandidates' => $voterSlipAccess ? route('voter-slips.candidates.index') : null,
                'voterSlip' => $voterSlipAccess ? route('voter-slips.show') : null,
                'voterBackup' => $voterSlipAccess ? route('voter-slips.backup.show') : null,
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
                'payroll' => $canManageSales ? route('payroll.index') : null,
                'cashbook' => $salesRole ? route('cashbook.index') : null,
                'cashShifts' => $salesRole ? route('cash-shifts.index') : null,
                'bankReconciliation' => $canManageSales ? route('bank-reconciliation.index') : null,
                'inventory' => $canManageSales ? route('inventory.stock') : null,
                'daySummary' => $canManageSales ? route('reports.day') : null,
                'salesReport' => $readsSales ? route('reports.sales') : null,
                'duesReport' => $readsSales ? route('reports.dues') : null,
                'incomeExpense' => $canManageSales ? route('reports.income-expense') : null,
                'serviceProfit' => $canManageSales ? route('reports.service-profit') : null,
                'management' => $hasManagement ? route('manage.branches.index', $workspace->slug) : null,
                'shopSettings' => $hasManagement && $isOwner ? route('manage.settings.edit', $workspace->slug) : null,
                'catalog' => $isOwner && $hasManagement ? CatalogEntity::Category->url('index', $workspace->slug) : null,
                'subscription' => $isOwner ? route('subscription.show') : null,
                'support' => $isOwner ? route('support.index', $workspace->slug) : null,
                'newShop' => route('shops.register'),
                'platformHome' => $user->canReviewShops() || $user->canManagePlans() || $user->canReviewBilling() ? route('admin.home') : null,
                'platformRequests' => $user->isSuperAdmin() ? route('admin.requests.index') : null,
                'platformMessaging' => $user->isSuperAdmin() ? route('admin.messaging.index') : null,
                'platformMessages' => $user->isSuperAdmin() ? route('admin.messaging.history') : null,
                'platformSettings' => $user->isSuperAdmin() ? route('admin.settings.index') : null,
                'platformShops' => $user->canReviewShops() ? route('admin.shops.index') : null,
                'platformCustomers' => $user->canReviewShops() ? route('admin.customers.index') : null,
                'platformVoterSlips' => $user->canReviewShops() ? route('admin.voter-slips.index') : null,
                'platformSupport' => $user->canReviewShops() ? route('admin.support.index') : null,
                'platformPlans' => $user->canManagePlans() ? route('admin.plans.index') : null,
                'platformCoupons' => $user->canManagePlans() ? route('admin.coupons.index') : null,
                'platformPages' => $user->canManagePlans() ? route('admin.pages.index') : null,
                'platformBilling' => $user->canReviewBilling() ? route('admin.billing.index') : null,
            ],
        ];
        $request->attributes->set(self::REQUEST_KEY, $access);

        return $access;
    }
}
