<?php

namespace App\Http\Controllers;

use App\CatalogEntity;
use App\PrintCostAccess;
use App\SalesInvoices;
use App\ShopDashboard;
use App\ShopExpenses;
use App\ShopSettings;
use App\SubscriptionAccess;
use App\TenantRoles;
use App\VoterSlips;
use App\WorkspaceAccess;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class WorkspaceController extends Controller
{
    public function show(Request $request): Response
    {
        $branches = WorkspaceAccess::branches($request->user())->orderBy('tenants.name_bn')->orderBy('branches.code')->get([
            'branches.id',
            'branches.name_bn as branch_bn',
            'branches.name_en as branch_en',
            'tenants.name_bn as shop_bn',
            'tenants.name_en as shop_en',
        ]);

        $selectedBranch = $request->session()->get('workspace_branch');
        if ($selectedBranch !== null && ! $branches->contains('id', $selectedBranch)) {
            $request->session()->forget('workspace_branch');
            $selectedBranch = null;
        }

        $workspace = WorkspaceAccess::selected($request);
        $isOwner = $workspace !== null && WorkspaceAccess::ownedShops($request->user())
            ->where('tenants.id', $workspace->tenant_id)->exists();
        $term = $workspace === null ? null : SubscriptionAccess::effective($workspace->tenant_id);
        $hasManagement = $workspace !== null && ($isOwner || TenantRoles::allows($request->user(), $workspace->tenant_id, TenantRoles::VIEW_BRANCHES))
            && SubscriptionAccess::hasModule($term, 'M02');
        $hasPhoto = SubscriptionAccess::hasModule($term, 'M03');
        $hasIdCopy = SubscriptionAccess::hasModule($term, 'M04');
        $hasSignatureResize = SubscriptionAccess::hasModule($term, 'M18');
        $hasScanner = SubscriptionAccess::hasModule($term, 'M05');
        $hasPdfTools = SubscriptionAccess::hasModule($term, 'M06');
        $hasCodeGenerator = SubscriptionAccess::hasModule($term, 'M10');
        $hasBanglaTools = SubscriptionAccess::hasModule($term, 'M20');
        $hasCvBuilder = SubscriptionAccess::hasModule($term, 'M07');
        $hasFileTransfer = SubscriptionAccess::hasModule($term, 'M11');
        $hasCustomers = SubscriptionAccess::hasModule($term, 'M12');
        $hasPrinters = SubscriptionAccess::hasModule($term, 'M14');
        $hasTemplates = SubscriptionAccess::hasModule($term, 'M08');
        $canManagePrices = $workspace !== null && SubscriptionAccess::hasModule($term, 'M23') && PrintCostAccess::canManage($request->user(), $workspace->tenant_id);
        $canQuote = $canManagePrices || ($workspace !== null && SubscriptionAccess::hasModule($term, 'M23') && PrintCostAccess::canQuote($request->user(), $workspace->tenant_id));
        $salesRole = $workspace !== null && SalesInvoices::canAccess($request->user(), $workspace->tenant_id, $term);
        $canManageSales = $salesRole && ShopExpenses::canManage($request->user(), $workspace->tenant_id);
        $documentRole = $workspace !== null
            && ($hasPhoto || $hasIdCopy || $hasSignatureResize || $hasScanner || $hasPdfTools || $hasCodeGenerator || $hasBanglaTools || $hasCvBuilder || $hasFileTransfer || $hasCustomers || $hasPrinters || $hasTemplates)
            && TenantRoles::canUseDocumentTools($request->user(), $workspace->tenant_id);
        $voterSlipAccess = $workspace !== null && VoterSlips::authorization($workspace->tenant_id) !== null && VoterSlips::canUse($request->user(), $workspace->tenant_id);
        $canWorkOnJobs = $hasCustomers && $documentRole;
        $invitations = DB::table('memberships')->join('tenants', 'tenants.id', '=', 'memberships.tenant_id')
            ->leftJoin('branches', function (JoinClause $join): void {
                $join->on('branches.id', '=', 'memberships.branch_id')->on('branches.tenant_id', '=', 'memberships.tenant_id');
            })->where('memberships.user_id', $request->user()->getKey())
            ->where('memberships.status', 'invited')->where('tenants.status', 'active')
            ->orderBy('memberships.id')->limit(10)
            ->get(['memberships.id', 'tenants.name_bn', 'tenants.name_en', 'branches.name_bn as branch_bn', 'branches.name_en as branch_en'])
            ->map(fn (object $invite): array => [
                ...(array) $invite,
                'acceptUrl' => route('manage.invitations.respond', [$invite->id, 'accept']),
                'declineUrl' => route('manage.invitations.respond', [$invite->id, 'decline']),
            ]);

        $blockedShops = DB::table('memberships')->join('tenants', 'tenants.id', '=', 'memberships.tenant_id')
            ->where('memberships.user_id', $request->user()->getKey())
            ->where('memberships.status', 'active')
            ->whereIn('tenants.status', ['suspended', 'archived'])
            ->orderBy('tenants.id')->limit(10)
            ->get(['tenants.slug', 'tenants.name_bn', 'tenants.name_en', 'tenants.status']);

        return Inertia::render('Workspace', [
            'branches' => $branches,
            'blockedShops' => $blockedShops,
            'selectedBranch' => $selectedBranch,
            'canManageSubscription' => $isOwner,
            'catalogUrl' => $isOwner && $hasManagement
                ? CatalogEntity::Category->url('index', $workspace->slug)
                : null,
            'managementUrl' => $hasManagement ? route('manage.branches.index', $workspace->slug) : null,
            'supportUrl' => $isOwner ? route('support.index', $workspace->slug) : null,
            'supportAnswered' => $isOwner ? DB::table('support_tickets')->where('tenant_id', $workspace->tenant_id)->where('state', 'answered')->count() : null,
            'shopSettingsUrl' => $hasManagement && $isOwner ? route('manage.settings.edit', $workspace->slug) : null,
            'shopOverview' => $workspace === null ? null : ShopSettings::overview($workspace),
            'photoStudioUrl' => $hasPhoto && $documentRole ? route('photo.studio') : null,
            'idCopyUrl' => $hasIdCopy && $documentRole ? route('id-copy.studio') : null,
            'signatureResizeUrl' => $hasSignatureResize && $documentRole ? route('signature-resize.studio') : null,
            'photoResizeUrl' => $hasSignatureResize && $documentRole ? route('photo-resize.studio') : null,
            'documentScannerUrl' => $hasScanner && $documentRole ? route('scanner.studio') : null,
            'pdfToolsUrl' => $hasPdfTools && $documentRole ? route('pdf.studio') : null,
            'codeGeneratorUrl' => $hasCodeGenerator && $documentRole ? route('codes.studio') : null,
            'banglaToolsUrl' => $hasBanglaTools && $documentRole ? route('bangla.studio') : null,
            'cvBuilderUrl' => $hasCvBuilder && $documentRole ? route('cv.studio') : null,
            'voterSlipUrl' => $voterSlipAccess ? route('voter-slips.show') : null,
            'fileTransferUrl' => $hasFileTransfer && $documentRole ? route('transfer.studio') : null,
            'customersUrl' => $hasCustomers && $documentRole ? route('customers.index') : null,
            'jobsUrl' => $canWorkOnJobs ? route('jobs.index') : null,
            'newJobUrl' => $canWorkOnJobs ? route('jobs.create') : null,
            'printersUrl' => $hasPrinters && $documentRole ? route('printers.index') : null,
            'templatesUrl' => $hasTemplates && $documentRole ? route('templates.index') : null,
            'printCostUrl' => $canQuote ? route('print.cost') : null,
            'printQuotesUrl' => $canQuote ? route('print.quotes') : null,
            'printPricesUrl' => $canManagePrices ? route('print.rates') : null,
            'invoicesUrl' => $salesRole ? route('invoices.index') : null,
            'counterUrl' => $salesRole ? route('invoices.counter') : null,
            'cashbookUrl' => $salesRole ? route('cashbook.index') : null,
            'cashShiftsUrl' => $salesRole ? route('cash-shifts.index') : null,
            'bankReconciliationUrl' => $canManageSales ? route('bank-reconciliation.index') : null,
            'incomeExpenseUrl' => $canManageSales ? route('reports.income-expense') : null,
            'expensesUrl' => $canManageSales ? route('expenses.index') : null,
            'inventoryUrl' => $canManageSales ? route('inventory.stock') : null,
            'today' => $salesRole || $canWorkOnJobs ? ShopDashboard::today($workspace, $salesRole, $canWorkOnJobs) : null,
            'recentJobs' => $canWorkOnJobs ? ShopDashboard::recentJobs($workspace) : [],
            'invitations' => $invitations,
        ]);
    }

    public function select(Request $request): RedirectResponse
    {
        $branchId = (int) $request->validate(['branch_id' => ['required', 'integer', 'min:1']])['branch_id'];
        abort_unless(WorkspaceAccess::branches($request->user())->where('branches.id', $branchId)->exists(), 404);

        $request->session()->put('workspace_branch', $branchId);

        return to_route('dashboard');
    }
}
