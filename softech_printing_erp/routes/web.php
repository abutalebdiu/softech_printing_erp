<?php

use App\CatalogEntity;
use App\DeskTool;
use App\Http\Controllers\AccountController;
use App\Http\Controllers\AccountPasswordController;
use App\Http\Controllers\BanglaToolsController;
use App\Http\Controllers\BankReconciliationController;
use App\Http\Controllers\BranchManagementController;
use App\Http\Controllers\CashShiftController;
use App\Http\Controllers\CatalogController;
use App\Http\Controllers\CodeGeneratorController;
use App\Http\Controllers\CustomerProfileController;
use App\Http\Controllers\CvBuilderController;
use App\Http\Controllers\DaySummaryController;
use App\Http\Controllers\DeskToolController;
use App\Http\Controllers\DocumentScannerController;
use App\Http\Controllers\FileTransferController;
use App\Http\Controllers\IdCopyController;
use App\Http\Controllers\ImageCompressController;
use App\Http\Controllers\IncomeExpenseReportController;
use App\Http\Controllers\JobTrackingController;
use App\Http\Controllers\PasswordResetController;
use App\Http\Controllers\PayrollController;
use App\Http\Controllers\PdfToolsController;
use App\Http\Controllers\PhotoResizeController;
use App\Http\Controllers\PhotoWorkspaceController;
use App\Http\Controllers\PlatformBillingController;
use App\Http\Controllers\PlatformCouponController;
use App\Http\Controllers\PlatformCustomerController;
use App\Http\Controllers\PlatformDashboardController;
use App\Http\Controllers\PlatformMessageController;
use App\Http\Controllers\PlatformMessagingController;
use App\Http\Controllers\PlatformPageController;
use App\Http\Controllers\PlatformPlanController;
use App\Http\Controllers\PlatformRequestController;
use App\Http\Controllers\PlatformSettingsController;
use App\Http\Controllers\PlatformShopController;
use App\Http\Controllers\PlatformSupportController;
use App\Http\Controllers\PlatformTwoFactorController;
use App\Http\Controllers\PlatformUserController;
use App\Http\Controllers\PlatformVoterSlipController;
use App\Http\Controllers\PrintAgentController;
use App\Http\Controllers\PrintBillController;
use App\Http\Controllers\PrintCostController;
use App\Http\Controllers\PrinterProfileController;
use App\Http\Controllers\PrintOrderController;
use App\Http\Controllers\PublicSiteController;
use App\Http\Controllers\PurchaseInventoryController;
use App\Http\Controllers\SalesExportController;
use App\Http\Controllers\SalesInvoiceController;
use App\Http\Controllers\SalesReportController;
use App\Http\Controllers\ServiceJobController;
use App\Http\Controllers\ServiceProfitController;
use App\Http\Controllers\ShopDataController;
use App\Http\Controllers\ShopExpenseController;
use App\Http\Controllers\ShopOnboardingController;
use App\Http\Controllers\ShopSettingsController;
use App\Http\Controllers\SignatureResizeController;
use App\Http\Controllers\StaffManagementController;
use App\Http\Controllers\SubscriptionBillingController;
use App\Http\Controllers\SubscriptionController;
use App\Http\Controllers\SupportController;
use App\Http\Controllers\TemplateLibraryController;
use App\Http\Controllers\TransferCounterController;
use App\Http\Controllers\TransferUploadController;
use App\Http\Controllers\VoterBackupController;
use App\Http\Controllers\VoterCandidateController;
use App\Http\Controllers\VoterCentreController;
use App\Http\Controllers\VoterController;
use App\Http\Controllers\VoterListController;
use App\Http\Controllers\VoterSlipController;
use App\Http\Controllers\VoterSlipRequestController;
use App\Http\Controllers\WorkspaceController;
use App\Http\Middleware\EncryptHistory;
use App\Http\Middleware\EnsureAccountIsActive;
use App\Http\Middleware\EnsureAccountIsApproved;
use App\Http\Middleware\EnsureBranchChosen;
use App\Http\Middleware\EnsureCatalogAccess;
use App\Http\Middleware\EnsureCustomerAccess;
use App\Http\Middleware\EnsurePlatformAccess;
use App\Http\Middleware\EnsurePlatformBillingReviewer;
use App\Http\Middleware\EnsurePlatformPlanManager;
use App\Http\Middleware\EnsurePlatformSecondFactor;
use App\Http\Middleware\EnsurePlatformShopReviewer;
use App\Http\Middleware\EnsurePlatformSuperAdmin;
use App\Http\Middleware\EnsurePrintCostAccess;
use App\Http\Middleware\EnsurePrinterAccess;
use App\Http\Middleware\EnsureSalesInvoiceAccess;
use App\Http\Middleware\EnsureTemplateAccess;
use App\Http\Middleware\EnsureVoterSlipAccess;
use App\Http\Middleware\PublicToolPage;
use App\ShopLifecycle;
use App\UserAccounts;
use Illuminate\Support\Facades\Route;

Route::get('/', [PublicSiteController::class, 'home'])->name('home');
Route::get('/robots.txt', [PublicSiteController::class, 'robots'])->name('site.robots');
Route::get('/sitemap.xml', [PublicSiteController::class, 'sitemap'])->name('site.sitemap');
Route::prefix('{locale}')->whereIn('locale', ['bn', 'en'])->name('site.')->group(function (): void {
    Route::get('/', [PublicSiteController::class, 'home'])->name('home');
    Route::get('/pricing', [PublicSiteController::class, 'pricing'])->name('pricing');
    Route::get('/help', [PublicSiteController::class, 'help'])->name('help');
    Route::get('/page/{slug}', [PublicSiteController::class, 'page'])->where('slug', '[a-z0-9]+(?:-[a-z0-9]+)*')->name('page');
});
Route::put('/language', [AccountController::class, 'language'])->name('language');
Route::middleware(PublicToolPage::class)->group(function (): void {
    Route::get('/tools/passport-photo', [PhotoWorkspaceController::class, 'freeTool'])->name('photo.free');
    Route::get('/tools/id-copy', [IdCopyController::class, 'freeTool'])->middleware(EncryptHistory::class)->name('id-copy.free');
    Route::get('/tools/signature-resize', [SignatureResizeController::class, 'freeTool'])
        ->middleware(EncryptHistory::class)->name('signature-resize.free');
    Route::get('/tools/photo-resize', [PhotoResizeController::class, 'freeTool'])
        ->middleware(EncryptHistory::class)->name('photo-resize.free');
    Route::get('/tools/document-scanner', [DocumentScannerController::class, 'freeTool'])
        ->middleware(EncryptHistory::class)->name('scanner.free');
    Route::get('/tools/pdf', [PdfToolsController::class, 'freeTool'])
        ->middleware(EncryptHistory::class)->name('pdf.free');
    Route::get('/tools/qr-barcode', [CodeGeneratorController::class, 'freeTool'])
        ->middleware(EncryptHistory::class)->name('codes.free');
    Route::get('/tools/bangla', [BanglaToolsController::class, 'freeTool'])
        ->middleware(EncryptHistory::class)->name('bangla.free');
    Route::get('/tools/cv', [CvBuilderController::class, 'freeTool'])
        ->middleware(EncryptHistory::class)->name('cv.free');
    Route::get('/tools/image-compress', [ImageCompressController::class, 'freeTool'])
        ->middleware(EncryptHistory::class)->name('compress.free');
});

Route::prefix('receive/{token}')->where(['token' => '[A-Za-z0-9]{48}'])
    ->middleware(EncryptHistory::class)->name('transfer.public.')->group(function (): void {
        Route::get('/', [TransferUploadController::class, 'show'])->middleware('throttle:60,1,transfer-read:')->name('show');
        Route::post('/', [TransferUploadController::class, 'store'])->middleware('throttle:transfer-upload')->name('store');
        Route::put('/', [TransferUploadController::class, 'language'])->middleware('throttle:12,1,transfer-language:')->name('language');
    });

// The permanent QR a shop keeps at its counter. Anyone may open it; sending files needs today's code.
Route::prefix('receive/counter/{token}')->where(['token' => '[A-Za-z0-9]{48}'])
    ->middleware(EncryptHistory::class)->name('transfer.public.counter.')->group(function (): void {
        Route::get('/', [TransferUploadController::class, 'counter'])->middleware('throttle:60,1,transfer-counter-read:')->name('show');
        Route::post('/', [TransferUploadController::class, 'sendToCounter'])->middleware('throttle:transfer-counter')->name('store');
        Route::put('/', [TransferUploadController::class, 'counterLanguage'])->middleware('throttle:12,1,transfer-language:')->name('language');
    });

// The private link a shop gives a customer to see one job; no account is needed.
Route::get('/track/{token}', [JobTrackingController::class, 'show'])->where('token', '[A-Za-z0-9]{48}')
    ->middleware('throttle:60,1,track:')->name('track.show');

Route::middleware('guest')->group(function (): void {
    Route::get('/login', [AccountController::class, 'loginForm'])->name('login');
    Route::post('/login', [AccountController::class, 'login'])->middleware('throttle:login');
    Route::get('/register', [AccountController::class, 'registrationForm'])->name('register');
    Route::post('/register', [AccountController::class, 'register'])->middleware('throttle:6,1,register:');
    Route::get('/forgot-password', [PasswordResetController::class, 'requestForm'])->name('password.request');
    Route::post('/forgot-password', [PasswordResetController::class, 'sendLink'])->middleware('throttle:6,1,forgot:')->name('password.email');
    Route::get('/reset-password/{token}', [PasswordResetController::class, 'resetForm'])->where('token', '[A-Fa-f0-9]{64}')
        ->middleware(EncryptHistory::class)->name('password.reset');
    Route::post('/reset-password', [PasswordResetController::class, 'reset'])->middleware('throttle:6,1,reset:')->name('password.update');
    Route::post('/forgot-password/sms', [PasswordResetController::class, 'sendCode'])->middleware('throttle:6,1,forgot-sms:')->name('password.sms');
    Route::get('/forgot-password/code', [PasswordResetController::class, 'codeForm'])->middleware(EncryptHistory::class)->name('password.code');
    Route::post('/forgot-password/code', [PasswordResetController::class, 'resetByCode'])->middleware('throttle:12,1,sms-code:')->name('password.code.reset');
});

Route::middleware('auth')->group(function (): void {
    Route::post('/logout', [AccountController::class, 'logout'])->name('logout');
    Route::get('/email/verify', [AccountController::class, 'verificationNotice'])->name('verification.notice');
    Route::get('/email/verify/{id}/{hash}', [AccountController::class, 'verify'])
        ->middleware(['signed', 'throttle:6,1,verify:'])->name('verification.verify');
    Route::put('/email/verify/address', [AccountController::class, 'changeEmail'])
        ->middleware('throttle:6,1,address:')->name('verification.email');
    Route::post('/email/verification-notification', [AccountController::class, 'resendVerification'])
        ->middleware('throttle:6,1,resend:')->name('verification.send');
    Route::get('/account/waiting', [AccountController::class, 'approvalNotice'])->name('approval.notice');

    Route::middleware(['verified', EnsureAccountIsActive::class, EnsureAccountIsApproved::class, EnsureBranchChosen::class])->group(function (): void {
        Route::get('/app', [WorkspaceController::class, 'show'])->name('dashboard');
        Route::get('/app/account/password', [AccountPasswordController::class, 'edit'])->name('account.password.edit');
        Route::put('/app/account/password', [AccountPasswordController::class, 'update'])
            ->middleware('throttle:6,1,password:')->name('account.password.update');
        Route::put('/app/account/phone', [AccountPasswordController::class, 'updatePhone'])
            ->middleware('throttle:6,1,phone:')->name('account.phone.update');
        Route::get('/app/tools/passport-photo', [PhotoWorkspaceController::class, 'studio'])->name('photo.studio');
        Route::get('/app/tools/id-copy', [IdCopyController::class, 'studio'])->middleware(EncryptHistory::class)->name('id-copy.studio');
        Route::get('/app/tools/signature-resize', [SignatureResizeController::class, 'studio'])
            ->middleware(EncryptHistory::class)->name('signature-resize.studio');
        Route::get('/app/tools/photo-resize', [PhotoResizeController::class, 'studio'])
            ->middleware(EncryptHistory::class)->name('photo-resize.studio');
        Route::get('/app/tools/document-scanner', [DocumentScannerController::class, 'studio'])
            ->middleware(EncryptHistory::class)->name('scanner.studio');
        Route::get('/app/tools/pdf', [PdfToolsController::class, 'studio'])
            ->middleware(EncryptHistory::class)->name('pdf.studio');
        Route::get('/app/tools/qr-barcode', [CodeGeneratorController::class, 'studio'])
            ->middleware(EncryptHistory::class)->name('codes.studio');
        Route::get('/app/tools/bangla', [BanglaToolsController::class, 'studio'])
            ->middleware(EncryptHistory::class)->name('bangla.studio');
        Route::get('/app/tools/cv', [CvBuilderController::class, 'studio'])
            ->middleware(EncryptHistory::class)->name('cv.studio');
        foreach (DeskTool::cases() as $deskTool) {
            Route::get('/app/tools/'.$deskTool->value, [DeskToolController::class, 'studio'])->defaults('tool', $deskTool->value)
                ->middleware(EncryptHistory::class)->name($deskTool->route());
        }
        Route::post('/app/tools/memo-book/designs', [DeskToolController::class, 'storeDesign'])
            ->middleware('throttle:30,1,memo-design:')->name('memo-book.designs.store');
        Route::delete('/app/tools/memo-book/designs/{design}', [DeskToolController::class, 'destroyDesign'])
            ->where('design', '[1-9][0-9]{0,17}')->name('memo-book.designs.destroy');
        Route::prefix('app/customers')->where(['customer' => '[1-9][0-9]{0,17}'])
            ->middleware([EncryptHistory::class, EnsureCustomerAccess::class])->name('customers.')->group(function (): void {
                Route::get('/', [CustomerProfileController::class, 'index'])->name('index');
                Route::get('/new', [CustomerProfileController::class, 'form'])->name('create');
                Route::post('/', [CustomerProfileController::class, 'save'])->name('store');
                Route::post('/search', [CustomerProfileController::class, 'search'])->name('search');
                Route::post('/quick', [CustomerProfileController::class, 'quick'])->name('quick');
                Route::get('/{customer}', [CustomerProfileController::class, 'form'])->name('edit');
                Route::put('/{customer}', [CustomerProfileController::class, 'save'])->name('update');
                Route::post('/{customer}/consent', [CustomerProfileController::class, 'consent'])->name('consent');
                Route::post('/{customer}/archive', [CustomerProfileController::class, 'archive'])->name('archive');
                Route::post('/{customer}/restore', [CustomerProfileController::class, 'restore'])->name('restore');
            });
        Route::prefix('app/jobs')->where(['job' => '[1-9][0-9]{0,17}'])
            ->middleware([EncryptHistory::class, EnsureCustomerAccess::class])->name('jobs.')->group(function (): void {
                Route::get('/', [ServiceJobController::class, 'index'])->name('index');
                Route::get('/board', [ServiceJobController::class, 'board'])->name('board');
                Route::post('/board/{job}/status', [ServiceJobController::class, 'status'])->name('board.status');
                Route::get('/new', [ServiceJobController::class, 'form'])->name('create');
                Route::post('/', [ServiceJobController::class, 'store'])->name('store');
                Route::post('/lookup', [ServiceJobController::class, 'lookup'])->name('lookup');
                Route::get('/{job}', [ServiceJobController::class, 'show'])->name('show');
                Route::get('/{job}/edit', [ServiceJobController::class, 'edit'])->name('edit');
                Route::put('/{job}', [ServiceJobController::class, 'update'])->name('update');
                Route::post('/{job}/status', [ServiceJobController::class, 'status'])->name('status');
                Route::post('/{job}/assignees', [ServiceJobController::class, 'assignees'])->name('assignees');
                Route::post('/{job}/assignment', [ServiceJobController::class, 'assignment'])->name('assignment');
                Route::post('/{job}/tracking', [ServiceJobController::class, 'share'])->middleware('throttle:30,1,track-issue:')->name('tracking.store');
                Route::delete('/{job}/tracking', [ServiceJobController::class, 'unshare'])->name('tracking.destroy');
            });
        Route::prefix('app/printers')->name('printers.')->where(['printer' => '[1-9][0-9]{0,17}'])
            ->middleware([EncryptHistory::class, EnsurePrinterAccess::class])->group(function (): void {
                Route::get('/', [PrinterProfileController::class, 'index'])->name('index');
                Route::get('/new', [PrinterProfileController::class, 'form'])->name('create');
                Route::post('/', [PrinterProfileController::class, 'save'])->name('store');
                Route::get('/{printer}/edit', [PrinterProfileController::class, 'form'])->name('edit');
                Route::put('/{printer}', [PrinterProfileController::class, 'save'])->name('update');
                Route::post('/{printer}/{action}', [PrinterProfileController::class, 'state'])->whereIn('action', ['archive', 'restore'])->name('state');
            });
        Route::prefix('app/print-cost')->name('print.')
            ->middleware([EncryptHistory::class, EnsurePrintCostAccess::class])->group(function (): void {
                Route::get('/', [PrintCostController::class, 'calculator'])->name('cost');
                Route::get('/quotes', [PrintCostController::class, 'quotes'])->name('quotes');
                Route::post('/quotes', [PrintCostController::class, 'store'])->name('quotes.store');
                Route::get('/quotes/{quote}', [PrintCostController::class, 'quote'])->where('quote', '[1-9][0-9]{0,17}')->name('quotes.show');
                Route::get('/prices', [PrintCostController::class, 'rates'])->name('rates');
                Route::put('/prices', [PrintCostController::class, 'saveRates'])->name('rates.save');
            });
        Route::prefix('app/voter-slips')->name('voter-slips.')
            ->middleware([EncryptHistory::class, EnsureVoterSlipAccess::class])
            ->where(['list' => '[1-9][0-9]{0,17}', 'voter' => '[1-9][0-9]{0,17}', 'centre' => '[1-9][0-9]{0,17}', 'candidate' => '[1-9][0-9]{0,17}', 'run' => '[1-9][0-9]{0,17}'])
            ->group(function (): void {
                Route::get('/', [VoterSlipController::class, 'show'])->name('show');
                Route::post('/runs', [VoterSlipController::class, 'store'])->middleware('throttle:30,1,voter-slip-run:')->name('runs.store');
                Route::get('/runs/{run}', [VoterSlipController::class, 'run'])->name('runs.show');
                Route::get('/voters/search', [VoterSlipController::class, 'search'])->middleware('throttle:60,1,voter-slip-search:')->name('voters.search');
                Route::get('/voters/sample', [VoterSlipController::class, 'sample'])->middleware('throttle:60,1,voter-slip-sample:')->name('voters.sample');

                Route::prefix('lists')->group(function (): void {
                    Route::get('/', [VoterListController::class, 'index'])->name('lists.index');
                    Route::get('/new', [VoterListController::class, 'create'])->name('lists.create');
                    Route::post('/', [VoterListController::class, 'store'])->middleware('throttle:30,1,voter-slip-list:')->name('lists.store');
                    Route::get('/{list}', [VoterListController::class, 'show'])->name('lists.show');
                    Route::get('/{list}/edit', [VoterListController::class, 'edit'])->name('lists.edit');
                    Route::put('/{list}', [VoterListController::class, 'update'])->name('lists.update');
                    Route::delete('/{list}', [VoterListController::class, 'destroy'])->name('lists.destroy');
                    Route::get('/{list}/csv', [VoterListController::class, 'csv'])->middleware('throttle:30,1,voter-slip-csv:')->name('lists.csv');
                    Route::get('/{list}/file', [VoterListController::class, 'file'])->middleware('throttle:30,1,voter-slip-file:')->name('lists.file');
                    Route::get('/{list}/voters/new', [VoterController::class, 'create'])->name('voters.create');
                    Route::post('/{list}/voters', [VoterController::class, 'store'])->name('voters.store');
                    Route::get('/{list}/voters/{voter}', [VoterController::class, 'show'])->name('voters.show');
                    Route::get('/{list}/voters/{voter}/edit', [VoterController::class, 'edit'])->name('voters.edit');
                    Route::put('/{list}/voters/{voter}', [VoterController::class, 'update'])->name('voters.update');
                    Route::delete('/{list}/voters/{voter}', [VoterController::class, 'destroy'])->name('voters.destroy');
                });
                Route::prefix('centres')->name('centres.')->group(function (): void {
                    Route::get('/', [VoterCentreController::class, 'index'])->name('index');
                    Route::get('/new', [VoterCentreController::class, 'create'])->name('create');
                    Route::post('/', [VoterCentreController::class, 'store'])->name('store');
                    Route::get('/{centre}', [VoterCentreController::class, 'show'])->name('show');
                    Route::get('/{centre}/edit', [VoterCentreController::class, 'edit'])->name('edit');
                    Route::put('/{centre}', [VoterCentreController::class, 'update'])->name('update');
                    Route::delete('/{centre}', [VoterCentreController::class, 'destroy'])->name('destroy');
                });
                Route::prefix('candidates')->name('candidates.')->group(function (): void {
                    Route::get('/', [VoterCandidateController::class, 'index'])->name('index');
                    Route::get('/new', [VoterCandidateController::class, 'create'])->name('create');
                    Route::post('/', [VoterCandidateController::class, 'store'])->middleware('throttle:30,1,voter-slip-candidate:')->name('store');
                    Route::get('/{candidate}', [VoterCandidateController::class, 'show'])->name('show');
                    Route::get('/{candidate}/edit', [VoterCandidateController::class, 'edit'])->name('edit');
                    Route::get('/{candidate}/pictures', [VoterCandidateController::class, 'pictures'])->name('pictures');
                    Route::put('/{candidate}', [VoterCandidateController::class, 'update'])->middleware('throttle:30,1,voter-slip-candidate:')->name('update');
                    Route::delete('/{candidate}', [VoterCandidateController::class, 'destroy'])->name('destroy');
                });
                Route::prefix('backup')->name('backup.')->group(function (): void {
                    Route::get('/', [VoterBackupController::class, 'show'])->name('show');
                    Route::get('/data', [VoterBackupController::class, 'data'])->middleware('throttle:10,1,voter-slip-backup:')->name('data');
                    Route::post('/restore', [VoterBackupController::class, 'restore'])->middleware('throttle:5,1,voter-slip-restore:')->name('restore');
                });
            });
        Route::prefix('app/templates')->name('templates.')->where(['template' => '[1-9][0-9]{0,17}'])
            ->middleware([EncryptHistory::class, EnsureTemplateAccess::class])->group(function (): void {
                Route::get('/', [TemplateLibraryController::class, 'index'])->name('index');
                Route::get('/new', [TemplateLibraryController::class, 'form'])->name('create');
                Route::post('/', [TemplateLibraryController::class, 'save'])->name('store');
                Route::post('/starters', [TemplateLibraryController::class, 'starters'])->name('starters');
                Route::get('/{template}/edit', [TemplateLibraryController::class, 'form'])->name('edit');
                Route::get('/{template}/use', [TemplateLibraryController::class, 'use'])->name('use');
                Route::put('/{template}', [TemplateLibraryController::class, 'save'])->name('update');
                Route::post('/{template}/{action}', [TemplateLibraryController::class, 'state'])->whereIn('action', ['archive', 'restore'])->name('state');
            });
        Route::prefix('app/invoices')->where(['job' => '[1-9][0-9]{0,17}', 'invoice' => '[1-9][0-9]{0,17}', 'receipt' => '[1-9][0-9]{0,17}'])
            ->middleware([EncryptHistory::class, EnsureSalesInvoiceAccess::class])->name('invoices.')->group(function (): void {
                Route::get('/', [SalesInvoiceController::class, 'index'])->name('index');
                Route::get('/counter', [SalesInvoiceController::class, 'counter'])->name('counter');
                Route::post('/counter/lookup', [SalesInvoiceController::class, 'counterLookup'])->name('counter.lookup');
                Route::post('/counter', [SalesInvoiceController::class, 'postCounter'])->name('counter.post');
                Route::get('/jobs', [SalesInvoiceController::class, 'jobs'])->name('jobs');
                Route::get('/jobs/{job}', [SalesInvoiceController::class, 'preview'])->name('preview');
                Route::post('/jobs/{job}', [SalesInvoiceController::class, 'post'])->name('post');
                Route::get('/{invoice}', [SalesInvoiceController::class, 'show'])->name('show');
                Route::post('/{invoice}/payments', [SalesInvoiceController::class, 'receive'])->name('receive');
                Route::get('/{invoice}/payments/{receipt}/refund', [SalesInvoiceController::class, 'refundForm'])->name('refund.form');
                Route::post('/{invoice}/payments/{receipt}/refund', [SalesInvoiceController::class, 'refund'])->name('refund.post');
                Route::get('/{invoice}/void', [SalesInvoiceController::class, 'voidForm'])->name('void.form');
                Route::post('/{invoice}/void', [SalesInvoiceController::class, 'void'])->name('void.post');
            });
        Route::middleware([EncryptHistory::class, EnsureSalesInvoiceAccess::class])->group(function (): void {
            Route::prefix('app/bank-reconciliation')->name('bank-reconciliation.')->where(['payment' => '[1-9][0-9]{0,17}'])
                ->group(function (): void {
                    Route::get('/', [BankReconciliationController::class, 'index'])->name('index');
                    Route::get('/{payment}', [BankReconciliationController::class, 'review'])->name('review');
                    Route::post('/{payment}', [BankReconciliationController::class, 'confirm'])->name('confirm');
                });
            Route::get('/app/expenses', [ShopExpenseController::class, 'index'])->name('expenses.index');
            Route::get('/app/expenses/new', [ShopExpenseController::class, 'create'])->name('expenses.create');
            Route::post('/app/expenses', [ShopExpenseController::class, 'post'])->name('expenses.post');
            Route::get('/app/expenses/{expense}/reverse', [ShopExpenseController::class, 'reverseForm'])->where('expense', '[1-9][0-9]{0,17}')->name('expenses.reverse.form');
            Route::post('/app/expenses/{expense}/reverse', [ShopExpenseController::class, 'reverse'])->where('expense', '[1-9][0-9]{0,17}')->name('expenses.reverse.post');
            Route::get('/app/cashbook', [ShopExpenseController::class, 'cashbook'])->name('cashbook.index');
            Route::get('/app/reports/income-expense', IncomeExpenseReportController::class)->name('reports.income-expense');
            Route::get('/app/reports/day', DaySummaryController::class)->name('reports.day');
            Route::get('/app/reports/service-profit', [ServiceProfitController::class, 'index'])->name('reports.service-profit');
            Route::put('/app/reports/service-profit/costs', [ServiceProfitController::class, 'costs'])->name('reports.service-profit.costs');
            Route::get('/app/reports/sales', [SalesReportController::class, 'sales'])->name('reports.sales');
            Route::get('/app/reports/dues', [SalesReportController::class, 'dues'])->name('reports.dues');
            Route::get('/app/exports/invoices.csv', [SalesExportController::class, 'invoices'])->middleware('throttle:10,1,export:')->name('exports.invoices');
            Route::get('/app/exports/dues.csv', [SalesExportController::class, 'dues'])->middleware('throttle:10,1,export:')->name('exports.dues');
            Route::get('/app/exports/invoices.xlsx', [SalesExportController::class, 'invoicesExcel'])->middleware('throttle:10,1,export:')->name('exports.invoices.xlsx');
            Route::get('/app/exports/dues.xlsx', [SalesExportController::class, 'duesExcel'])->middleware('throttle:10,1,export:')->name('exports.dues.xlsx');
            Route::get('/app/exports/sales.xlsx', [SalesExportController::class, 'salesExcel'])->middleware('throttle:10,1,export:')->name('exports.sales.xlsx');
            Route::get('/app/exports/income-expense.xlsx', [SalesExportController::class, 'incomeExpenseExcel'])->middleware('throttle:10,1,export:')->name('exports.income-expense.xlsx');
            Route::get('/app/exports/cashbook.xlsx', [SalesExportController::class, 'cashbookExcel'])->middleware('throttle:10,1,export:')->name('exports.cashbook.xlsx');
            Route::get('/app/cash-shifts', [CashShiftController::class, 'index'])->name('cash-shifts.index');
            Route::post('/app/cash-shifts', [CashShiftController::class, 'open'])->name('cash-shifts.open');
            Route::post('/app/cash-shifts/{shift}/close', [CashShiftController::class, 'close'])->whereNumber('shift')->name('cash-shifts.close');
            Route::post('/app/cash-shifts/{shift}/finalize', [CashShiftController::class, 'finalize'])->whereNumber('shift')->name('cash-shifts.finalize');
            Route::prefix('app/payroll')->name('payroll.')->where(['employee' => '[1-9][0-9]{0,17}', 'entry' => '[1-9][0-9]{0,17}'])
                ->controller(PayrollController::class)->group(function (): void {
                    Route::get('/', 'index')->name('index');
                    Route::get('/attendance', 'attendance')->name('attendance');
                    Route::put('/attendance', 'saveAttendance')->name('attendance.save');
                    Route::get('/employees/new', 'employeeForm')->name('employees.create');
                    Route::post('/employees', 'saveEmployee')->name('employees.store');
                    Route::get('/employees/{employee}', 'show')->name('employees.show');
                    Route::get('/employees/{employee}/edit', 'employeeForm')->name('employees.edit');
                    Route::put('/employees/{employee}', 'saveEmployee')->name('employees.update');
                    Route::post('/employees/{employee}/advance', 'advance')->name('advance');
                    Route::post('/employees/{employee}/salary', 'salary')->name('salary');
                    Route::post('/employees/{employee}/{action}', 'state')->whereIn('action', ['left', 'return'])->name('employees.state');
                    Route::post('/entries/{entry}/cancel', 'cancel')->name('cancel');
                });
            Route::prefix('app/inventory')->name('inventory.')->where([
                'product' => '[1-9][0-9]{0,17}', 'supplier' => '[1-9][0-9]{0,17}', 'purchase' => '[1-9][0-9]{0,17}',
            ])->group(function (): void {
                Route::get('/', [PurchaseInventoryController::class, 'stock'])->name('stock');
                Route::get('/products/new', [PurchaseInventoryController::class, 'productForm'])->name('products.create');
                Route::post('/products', [PurchaseInventoryController::class, 'saveProduct'])->name('products.store');
                Route::get('/products/{product}/edit', [PurchaseInventoryController::class, 'productForm'])->name('products.edit');
                Route::put('/products/{product}', [PurchaseInventoryController::class, 'saveProduct'])->name('products.update');
                Route::get('/products/{product}/stock', [PurchaseInventoryController::class, 'stockMovements'])->name('stock.show');
                Route::post('/products/{product}/stock', [PurchaseInventoryController::class, 'recordStockMovement'])->name('stock.post');
                Route::get('/suppliers', [PurchaseInventoryController::class, 'suppliers'])->name('suppliers.index');
                Route::get('/suppliers/new', [PurchaseInventoryController::class, 'supplierForm'])->name('suppliers.create');
                Route::post('/suppliers', [PurchaseInventoryController::class, 'saveSupplier'])->name('suppliers.store');
                Route::get('/suppliers/{supplier}/edit', [PurchaseInventoryController::class, 'supplierForm'])->name('suppliers.edit');
                Route::put('/suppliers/{supplier}', [PurchaseInventoryController::class, 'saveSupplier'])->name('suppliers.update');
                Route::post('/suppliers/{supplier}/{action}', [PurchaseInventoryController::class, 'supplierState'])
                    ->whereIn('action', ['archive', 'restore'])->name('suppliers.state');
                Route::get('/purchases', [PurchaseInventoryController::class, 'purchases'])->name('purchases.index');
                Route::get('/purchases/new', [PurchaseInventoryController::class, 'purchaseForm'])->name('purchases.create');
                Route::post('/purchases/lookup', [PurchaseInventoryController::class, 'lookup'])->name('purchases.lookup');
                Route::post('/purchases', [PurchaseInventoryController::class, 'receive'])->name('purchases.receive');
                Route::get('/purchases/{purchase}', [PurchaseInventoryController::class, 'show'])->name('purchases.show');
                Route::post('/purchases/{purchase}/void', [PurchaseInventoryController::class, 'void'])->name('purchases.void');
            });
        });
        Route::prefix('app/file-transfer')->where(['session' => '[1-9][0-9]{0,17}', 'file' => '[1-9][0-9]{0,17}', 'counter' => '[1-9][0-9]{0,17}'])
            ->middleware(EncryptHistory::class)->name('transfer.')->group(function (): void {
                Route::get('/', [FileTransferController::class, 'index'])->name('studio');
                Route::post('/links', [FileTransferController::class, 'issue'])->middleware('throttle:12,1,transfer-issue:')->name('issue');
                Route::post('/links/{session}/revoke', [FileTransferController::class, 'revoke'])->name('revoke');
                Route::get('/files/{file}/download', [FileTransferController::class, 'download'])->name('download');
                Route::get('/files/{file}/preview', [FileTransferController::class, 'preview'])->name('preview');
                Route::get('/counters/{counter}/poster', [TransferCounterController::class, 'poster'])->name('counters.poster');
                Route::middleware('throttle:20,1,transfer-counter-manage:')->group(function (): void {
                    Route::post('/counters', [TransferCounterController::class, 'store'])->name('counters.store');
                    Route::post('/counters/{counter}/name', [TransferCounterController::class, 'rename'])->name('counters.rename');
                    Route::post('/counters/{counter}/replace', [TransferCounterController::class, 'replace'])->name('counters.replace');
                    Route::post('/counters/{counter}/state', [TransferCounterController::class, 'state'])->name('counters.state');
                    Route::post('/counters/{counter}/code', [TransferCounterController::class, 'code'])->name('counters.code');
                    Route::post('/counters/{counter}/mode', [TransferCounterController::class, 'mode'])->name('counters.mode');
                });
            });
        Route::prefix('app/print-orders')->where(['order' => '[1-9][0-9]{0,17}', 'agent' => '[1-9][0-9]{0,17}'])
            ->middleware(EncryptHistory::class)->name('orders.')->group(function (): void {
                Route::get('/', [PrintOrderController::class, 'index'])->name('index');
                Route::middleware('throttle:60,1,print-orders:')->group(function (): void {
                    Route::post('/{order}/start', [PrintOrderController::class, 'start'])->name('start');
                    Route::post('/{order}/printed', [PrintOrderController::class, 'printed'])->name('printed');
                    Route::post('/{order}/done', [PrintOrderController::class, 'done'])->name('done');
                    Route::post('/{order}/take', [PrintOrderController::class, 'take'])->name('take');
                    Route::post('/{order}/retry', [PrintOrderController::class, 'retry'])->name('retry');
                    Route::post('/{order}/close', [PrintOrderController::class, 'close'])->name('close');
                    Route::post('/{order}/reopen', [PrintOrderController::class, 'reopen'])->name('reopen');
                    Route::post('/prices', [PrintOrderController::class, 'prices'])->name('prices');
                    Route::post('/agents', [PrintAgentController::class, 'store'])->name('agents.store');
                    Route::post('/agents/pause', [PrintAgentController::class, 'pause'])->name('agents.pause');
                    Route::post('/agents/{agent}/code', [PrintAgentController::class, 'code'])->name('agents.code');
                    Route::post('/agents/{agent}/revoke', [PrintAgentController::class, 'revoke'])->name('agents.revoke');
                });
            });
        // Money for print orders: anyone who works in the shop may take it.
        Route::prefix('app/print-bills')->where(['order' => '[1-9][0-9]{0,17}'])
            ->middleware(EncryptHistory::class)->name('print-bills.')->group(function (): void {
                Route::get('/', [PrintBillController::class, 'index'])->name('index');
                Route::middleware('throttle:60,1,print-bills:')->group(function (): void {
                    Route::post('/{order}', [PrintBillController::class, 'post'])->name('post');
                    Route::post('/{order}/payments', [PrintBillController::class, 'receive'])->name('receive');
                });
            });
        Route::post('/app/workspace', [WorkspaceController::class, 'select'])->name('workspace.select');
        Route::get('/app/shops/register', [ShopOnboardingController::class, 'create'])->name('shops.register');
        Route::post('/app/shops/register', [ShopOnboardingController::class, 'store'])->middleware('throttle:8,1,register-shop:');
        Route::get('/app/shops/{shop}/registration', [ShopOnboardingController::class, 'show'])->name('shops.registration.show');
        Route::get('/app/subscription', [SubscriptionController::class, 'show'])->name('subscription.show');
        Route::post('/app/subscription/{shop}/trial', [SubscriptionController::class, 'startTrial'])->name('subscription.trial');
        Route::middleware(EncryptHistory::class)->group(function (): void {
            Route::get('/app/subscription/{shop}/billing', [SubscriptionBillingController::class, 'show'])->name('subscription.billing.show');
            Route::post('/app/subscription/{shop}/billing', [SubscriptionBillingController::class, 'submit'])
                ->middleware('throttle:10,1,billing-submit:')->name('subscription.billing.submit');
            Route::post('/app/subscription/{shop}/voter-slip', [VoterSlipRequestController::class, 'store'])
                ->middleware('throttle:10,1,voter-slip-request:')->name('subscription.voter-slip.store');
        });
        Route::get('/api/v1/modules', [SubscriptionController::class, 'modules'])->name('workspace.modules');

        Route::post('/app/invitations/{membership}/{action}', [StaffManagementController::class, 'respond'])
            ->where('membership', '[1-9][0-9]{0,17}')->whereIn('action', ['accept', 'decline'])->name('manage.invitations.respond');

        Route::get('/app/manage/{shop}/logo', [ShopSettingsController::class, 'logo'])->name('manage.logo');

        Route::prefix('app/support/{shop}')->name('support.')->middleware(EncryptHistory::class)
            ->where(['ticket' => '[1-9][0-9]{0,17}'])
            ->group(function (): void {
                Route::get('/', [SupportController::class, 'index'])->name('index');
                Route::get('/new', [SupportController::class, 'create'])->name('create');
                Route::post('/', [SupportController::class, 'store'])->middleware('throttle:10,1,support-ticket:')->name('store');
                Route::get('/{ticket}', [SupportController::class, 'show'])->name('show');
                Route::post('/{ticket}/reply', [SupportController::class, 'reply'])->middleware('throttle:30,1,support-reply:')->name('reply');
                Route::post('/{ticket}/close', [SupportController::class, 'close'])->name('close');
            });

        Route::prefix('app/manage/{shop}')->name('manage.')->middleware(EncryptHistory::class)
            ->where(['branch' => '[1-9][0-9]{0,17}', 'membership' => '[1-9][0-9]{0,17}'])
            ->group(function (): void {
                Route::get('/branches', [BranchManagementController::class, 'index'])->name('branches.index');
                Route::get('/branches/new', [BranchManagementController::class, 'form'])->name('branches.create');
                Route::post('/branches', [BranchManagementController::class, 'save'])->name('branches.store');
                Route::get('/branches/{branch}/edit', [BranchManagementController::class, 'form'])->name('branches.edit');
                Route::put('/branches/{branch}', [BranchManagementController::class, 'save'])->name('branches.update');
                Route::post('/branches/{branch}/{action}', [BranchManagementController::class, 'state'])
                    ->whereIn('action', ['archive', 'restore'])->name('branches.state');

                Route::get('/data.xlsx', [ShopDataController::class, 'own'])->middleware('throttle:10,1,shop-data:')->name('data');
                Route::get('/settings', [ShopSettingsController::class, 'edit'])->name('settings.edit');
                Route::put('/settings', [ShopSettingsController::class, 'update'])->name('settings.update');
                Route::post('/settings/logo', [ShopSettingsController::class, 'uploadLogo'])->middleware('throttle:10,1,shop-logo:')->name('settings.logo');
                Route::delete('/settings/logo', [ShopSettingsController::class, 'removeLogo'])->name('settings.logo.remove');
                Route::post('/settings/starter-categories', [ShopSettingsController::class, 'addStarterCategories'])->name('settings.starter');

                Route::get('/staff', [StaffManagementController::class, 'index'])->name('staff.index');
                Route::get('/staff/invite', [StaffManagementController::class, 'form'])->name('staff.invite');
                Route::post('/staff', [StaffManagementController::class, 'save'])->middleware('throttle:12,1,staff-invite:')->name('staff.store');
                Route::get('/staff/{membership}/edit', [StaffManagementController::class, 'form'])->name('staff.edit');
                Route::put('/staff/{membership}', [StaffManagementController::class, 'save'])->name('staff.update');
                Route::post('/staff/{membership}/{action}', [StaffManagementController::class, 'state'])
                    ->whereIn('action', ['suspend', 'resume', 'revoke'])->name('staff.state');
            });

        foreach (CatalogEntity::cases() as $entity) {
            Route::prefix('app/catalog/{shop}/'.$entity->value)->name('catalog.'.$entity->value.'.')
                ->middleware([EnsureCatalogAccess::class.':'.$entity->value, EncryptHistory::class])
                ->where(['entry' => '[1-9][0-9]{0,17}'])
                ->group(function (): void {
                    Route::get('/', [CatalogController::class, 'index'])->name('index');
                    Route::get('/new', [CatalogController::class, 'form'])->name('create');
                    Route::post('/', [CatalogController::class, 'save'])->name('store');
                    Route::get('/{entry}/edit', [CatalogController::class, 'form'])->name('edit');
                    Route::put('/{entry}', [CatalogController::class, 'save'])->name('update');
                    Route::post('/{entry}/archive', [CatalogController::class, 'archive'])->name('archive');
                    Route::post('/{entry}/restore', [CatalogController::class, 'restore'])->name('restore');
                });
        }

        Route::prefix('admin')->name('admin.')->middleware(EncryptHistory::class)->group(function (): void {
            Route::get('/two-factor', [PlatformTwoFactorController::class, 'show'])->name('two-factor.show');
            Route::post('/two-factor', [PlatformTwoFactorController::class, 'confirm'])
                ->middleware('throttle:6,1,platform-two-factor:')->name('two-factor.confirm');

            Route::get('/', PlatformDashboardController::class)
                ->middleware([EnsurePlatformAccess::class, EnsurePlatformSecondFactor::class])->name('home');

            Route::prefix('messaging')->name('messaging.')->middleware([EnsurePlatformSuperAdmin::class, EnsurePlatformSecondFactor::class])->group(function (): void {
                Route::get('/', [PlatformMessagingController::class, 'index'])->name('index');
                Route::put('/mail', [PlatformMessagingController::class, 'mail'])->name('mail');
                Route::put('/sms', [PlatformMessagingController::class, 'sms'])->name('sms');
                Route::post('/mail/test', [PlatformMessagingController::class, 'testMail'])->middleware('throttle:6,1,mail-test:')->name('mail-test');
                Route::post('/sms/test', [PlatformMessagingController::class, 'testSms'])->middleware('throttle:6,1,sms-test:')->name('sms-test');
                Route::get('/history', [PlatformMessageController::class, 'index'])->name('history');
                Route::post('/history/{message}/resend', [PlatformMessageController::class, 'resend'])
                    ->where('message', '[1-9][0-9]{0,17}')->middleware('throttle:20,1,message-resend:')->name('resend');
            });

            Route::prefix('settings')->name('settings.')->middleware([EnsurePlatformSuperAdmin::class, EnsurePlatformSecondFactor::class])->group(function (): void {
                Route::get('/', [PlatformSettingsController::class, 'index'])->name('index');
                Route::put('/', [PlatformSettingsController::class, 'update'])->name('update');
                Route::put('/reminders', [PlatformSettingsController::class, 'reminders'])->name('reminders');
                Route::put('/summary', [PlatformSettingsController::class, 'summary'])->name('summary');
            });

            // The owner of the platform answers everything a shop has asked for on one page.
            Route::prefix('requests')->name('requests.')->middleware([EnsurePlatformSuperAdmin::class, EnsurePlatformSecondFactor::class])->group(function (): void {
                Route::get('/', [PlatformRequestController::class, 'index'])->name('index');
                Route::put('/voter-fee', [PlatformRequestController::class, 'fee'])->name('fee');
                Route::post('/{shop}/approve', [PlatformRequestController::class, 'approve'])->name('approve');
                Route::post('/{shop}/reject', [PlatformRequestController::class, 'reject'])->name('reject');
            });

            Route::middleware([EnsurePlatformShopReviewer::class, EnsurePlatformSecondFactor::class])->group(function (): void {
                Route::get('/customers', PlatformCustomerController::class)->name('customers.index');
                // Reading the list is a shop reviewer's work; acting on an account is the platform owner's.
                Route::post('/customers/{user}/{action}', PlatformUserController::class)->where('user', '[1-9][0-9]{0,17}')
                    ->whereIn('action', UserAccounts::ACTIONS)->middleware([EnsurePlatformSuperAdmin::class, 'throttle:60,1,account-action:'])
                    ->name('customers.action');
                Route::get('/shops', [PlatformShopController::class, 'index'])->name('shops.index');
                Route::get('/shops/{shop}', [PlatformShopController::class, 'show'])->name('shops.show');
                Route::get('/shops/{shop}/data.xlsx', [ShopDataController::class, 'platform'])
                    ->middleware([EnsurePlatformSuperAdmin::class, 'throttle:10,1,shop-data:'])->name('shops.data');
                Route::post('/shops/{shop}/verify', [PlatformShopController::class, 'verify'])->name('shops.verify');
                Route::delete('/shops/{shop}', [PlatformShopController::class, 'destroy'])
                    ->middleware([EnsurePlatformSuperAdmin::class, 'throttle:20,1,shop-delete:'])->name('shops.destroy');
                Route::get('/voter-slips', [PlatformVoterSlipController::class, 'index'])->name('voter-slips.index');
                Route::get('/shops/{shop}/voter-slips', [PlatformVoterSlipController::class, 'show'])->name('voter-slips.show');
                Route::post('/shops/{shop}/voter-slips', [PlatformVoterSlipController::class, 'record'])->name('voter-slips.record');
                Route::post('/shops/{shop}/voter-slips/revoke', [PlatformVoterSlipController::class, 'revoke'])->name('voter-slips.revoke');
                Route::post('/shops/{shop}/state/{action}', [PlatformShopController::class, 'state'])
                    ->whereIn('action', array_keys(ShopLifecycle::ACTIONS))->name('shops.state');

                Route::prefix('support')->name('support.')->where(['ticket' => '[1-9][0-9]{0,17}'])->group(function (): void {
                    Route::get('/', [PlatformSupportController::class, 'index'])->name('index');
                    Route::get('/{ticket}', [PlatformSupportController::class, 'show'])->name('show');
                    Route::post('/{ticket}/reply', [PlatformSupportController::class, 'reply'])->middleware('throttle:60,1,platform-support-reply:')->name('reply');
                    Route::post('/{ticket}/close', [PlatformSupportController::class, 'close'])->name('close');
                    Route::post('/{ticket}/assign/{action}', [PlatformSupportController::class, 'assign'])->whereIn('action', ['take', 'release'])->name('assign');
                    Route::post('/{ticket}/priority', [PlatformSupportController::class, 'priority'])->name('priority');
                });
            });

            Route::middleware([EnsurePlatformPlanManager::class, EnsurePlatformSecondFactor::class])->group(function (): void {
                Route::get('/plans', [PlatformPlanController::class, 'index'])->name('plans.index');
                Route::post('/plans', [PlatformPlanController::class, 'store'])->name('plans.store');
                Route::post('/plans/{plan}/retire', [PlatformPlanController::class, 'retire'])->name('plans.retire');

                Route::prefix('coupons')->name('coupons.')->where(['coupon' => '[1-9][0-9]{0,17}'])->group(function (): void {
                    Route::get('/', [PlatformCouponController::class, 'index'])->name('index');
                    Route::get('/new', [PlatformCouponController::class, 'form'])->name('create');
                    Route::post('/', [PlatformCouponController::class, 'save'])->name('store');
                    Route::get('/{coupon}/edit', [PlatformCouponController::class, 'form'])->name('edit');
                    Route::put('/{coupon}', [PlatformCouponController::class, 'save'])->name('update');
                });

                Route::prefix('pages')->name('pages.')->where(['page' => '[1-9][0-9]{0,17}'])->group(function (): void {
                    Route::get('/', [PlatformPageController::class, 'index'])->name('index');
                    Route::get('/new', [PlatformPageController::class, 'form'])->name('create');
                    Route::post('/', [PlatformPageController::class, 'save'])->name('store');
                    Route::get('/{page}/edit', [PlatformPageController::class, 'form'])->name('edit');
                    Route::put('/{page}', [PlatformPageController::class, 'save'])->name('update');
                });
            });

            Route::middleware([EnsurePlatformBillingReviewer::class, EnsurePlatformSecondFactor::class])->group(function (): void {
                Route::get('/billing', [PlatformBillingController::class, 'index'])->name('billing.index');
                Route::post('/billing/{payment}/approve', [PlatformBillingController::class, 'approve'])
                    ->where('payment', '[1-9][0-9]{0,17}')->name('billing.approve');
                Route::post('/billing/{payment}/reject', [PlatformBillingController::class, 'reject'])
                    ->where('payment', '[1-9][0-9]{0,17}')->name('billing.reject');
            });
        });
    });
});
