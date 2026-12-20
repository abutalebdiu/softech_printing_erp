import { Link, router, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import AccountLayout, { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { bankReconciliationCopy } from '../layouts/bankReconciliation';
import { expenseCopy } from '../layouts/expenses';
import { incomeExpenseCopy } from '../layouts/incomeExpense';
import { printerCopy } from '../layouts/printers';
import { managementCopy, shopName, type Names } from '../layouts/ShopManagementLayout';
import { shopStatusCopy } from '../layouts/shopStatus';

type Branch = {
    id: number;
    branch_bn: string;
    branch_en: string | null;
    shop_bn: string;
    shop_en: string | null;
};

type Invitation = Names & { id: number; branch_bn: string | null; branch_en: string | null; acceptUrl: string; declineUrl: string };
type Props = {
    branches: Branch[];
    selectedBranch: number | null;
    canManageSubscription: boolean;
    catalogUrl: string | null;
    managementUrl: string | null;
    photoStudioUrl: string | null;
    idCopyUrl: string | null;
    signatureResizeUrl: string | null;
    documentScannerUrl: string | null;
    pdfToolsUrl: string | null;
    codeGeneratorUrl: string | null;
    fileTransferUrl: string | null;
    customersUrl: string | null;
    jobsUrl: string | null;
    printersUrl: string | null;
    invoicesUrl: string | null;
    counterUrl: string | null;
    cashbookUrl: string | null;
    cashShiftsUrl: string | null;
    bankReconciliationUrl: string | null;
    incomeExpenseUrl: string | null;
    expensesUrl: string | null;
    inventoryUrl: string | null;
    invitations: Invitation[];
    blockedShops: (Names & { slug: string; status: 'suspended' | 'archived' })[];
};

export default function Workspace({ branches, selectedBranch, canManageSubscription, catalogUrl, managementUrl, photoStudioUrl, idCopyUrl, signatureResizeUrl, documentScannerUrl, pdfToolsUrl, codeGeneratorUrl, fileTransferUrl, customersUrl, jobsUrl, printersUrl, invoicesUrl, counterUrl, cashbookUrl, cashShiftsUrl, bankReconciliationUrl, incomeExpenseUrl, expensesUrl, inventoryUrl, invitations, blockedShops }: Props) {
    const { locale, links, canReviewShops, canManagePlans, canReviewBilling, status, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const bangla = locale === 'bn';
    const copy = managementCopy[locale];
    const form = useForm({ branch_id: selectedBranch?.toString() ?? '' });
    const currentBranch = branches.find((branch) => branch.id === selectedBranch);

    function branchName(branch: Branch) {
        const shop = bangla ? branch.shop_bn : branch.shop_en ?? branch.shop_bn;
        const name = bangla ? branch.branch_bn : branch.branch_en ?? branch.branch_bn;

        return `${shop} · ${name}`;
    }

    function selectBranch(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.post(links.workspace);
    }

    return (
        <AccountLayout title={bangla ? 'দোকানের কাজের পাতা' : 'Shop workspace'}>
            {status && <p role="status" className="mb-4 rounded-lg bg-emerald-50 p-3 text-emerald-900">{status}</p>}
            {errors.invitation && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-red-800">{errors.invitation}</p>}
            {blockedShops.map((shop) => (
                <p key={shop.slug} role="alert" className="mb-4 rounded-lg bg-amber-50 p-3 text-amber-950">
                    <span className="font-semibold">{shopName(shop, locale)} · {shopStatusCopy[locale][shop.status]}</span><br />
                    {bangla ? 'এই দোকানে এখন কাজ করা যাবে না। প্ল্যাটফর্ম কর্তৃপক্ষের সাথে যোগাযোগ করুন।' : 'You cannot work in this shop now. Contact the platform team.'}
                </p>
            ))}
            {invitations.length > 0 && (
                <section className="mb-5 rounded-lg border border-slate-200 p-3">
                    <h2 className="font-semibold">{copy.invitationTitle}</h2>
                    <ul className="divide-y divide-slate-200">
                        {invitations.map((invitation) => {
                            const name = shopName(invitation, locale);
                            const branch = invitation.branch_bn ? shopName({ name_bn: invitation.branch_bn, name_en: invitation.branch_en }, locale) : copy.all;
                            return <li key={invitation.id} className="py-2">
                                <p className="break-words text-slate-800">{name} · {branch}</p>
                                <div className="flex flex-wrap gap-x-4">
                                    <Link href={invitation.acceptUrl} method="post" as="button" className={textLink} aria-label={copy.accept + ' ' + name}>{copy.accept}</Link>
                                    <Link href={invitation.declineUrl} method="post" as="button" className={textLink} aria-label={copy.decline + ' ' + name}>{copy.decline}</Link>
                                </div>
                            </li>;
                        })}
                    </ul>
                </section>
            )}
            {currentBranch && <p role="status" className="mb-5 rounded-lg bg-emerald-50 p-3 text-emerald-900">{branchName(currentBranch)}</p>}
            {branches.length > 0 ? (
                <form onSubmit={selectBranch} className="space-y-4">
                    <label htmlFor="branch_id" className="block font-medium">{bangla ? 'শাখা বাছুন' : 'Choose a branch'}</label>
                    <select id="branch_id" name="branch_id" required value={form.data.branch_id} onChange={(event) => form.setData('branch_id', event.target.value)} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" aria-invalid={!!form.errors.branch_id} aria-describedby={form.errors.branch_id ? 'branch-error' : undefined}>
                        <option value="" disabled>{bangla ? 'একটি শাখা বাছুন' : 'Select a branch'}</option>
                        {branches.map((branch) => <option key={branch.id} value={branch.id}>{branchName(branch)}</option>)}
                    </select>
                    {form.errors.branch_id && <p id="branch-error" role="alert" className="text-sm text-red-700">{form.errors.branch_id}</p>}
                    <button type="submit" disabled={form.processing || !form.data.branch_id} className={primaryButton}>{bangla ? 'শাখা নির্বাচন করুন' : 'Select branch'}</button>
                </form>
            ) : (
                <p className="text-slate-700">{bangla ? 'আপনার অ্যাকাউন্টে এখনো কোনো শাখা যুক্ত করা হয়নি।' : 'Your account has no assigned branch yet.'}</p>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-x-4">
                {photoStudioUrl && <Link href={photoStudioUrl} className={textLink}>{bangla ? 'পাসপোর্ট ছবি' : 'Passport photo'}</Link>}
                {idCopyUrl && <Link href={idCopyUrl} className={textLink}>{bangla ? 'আইডি কপি' : 'ID copy'}</Link>}
                {signatureResizeUrl && <Link href={signatureResizeUrl} className={textLink}>{bangla ? 'স্বাক্ষর রিসাইজ' : 'Resize signature'}</Link>}
                {documentScannerUrl && <Link href={documentScannerUrl} className={textLink}>{bangla ? 'ডকুমেন্ট স্ক্যানার' : 'Document scanner'}</Link>}
                {pdfToolsUrl && <Link href={pdfToolsUrl} className={textLink}>{bangla ? 'PDF টুলস' : 'PDF tools'}</Link>}
                {codeGeneratorUrl && <Link href={codeGeneratorUrl} className={textLink}>{bangla ? 'QR ও বারকোড' : 'QR and barcode'}</Link>}
                {fileTransferUrl && <Link href={fileTransferUrl} className={textLink}>{bangla ? 'QR দিয়ে ফাইল নিন' : 'Receive files by QR'}</Link>}
                {customersUrl && <Link href={customersUrl} className={textLink}>{bangla ? 'গ্রাহক' : 'Customers'}</Link>}
                {jobsUrl && <Link href={jobsUrl} className={textLink}>{bangla ? 'কাজের তালিকা' : 'Jobs'}</Link>}
                {printersUrl && <Link href={printersUrl} className={textLink}>{printerCopy[locale].title}</Link>}
                {invoicesUrl && <Link href={invoicesUrl} className={textLink}>{bangla ? 'বিল' : 'Invoices'}</Link>}
                {counterUrl && <Link href={counterUrl} className={textLink}>{bangla ? 'নতুন বিক্রি' : 'New sale'}</Link>}
                {expensesUrl && <Link href={expensesUrl} className={textLink}>{expenseCopy[locale].title}</Link>}
                {cashbookUrl && <Link href={cashbookUrl} className={textLink}>{expenseCopy[locale].cashbook}</Link>}
                {cashShiftsUrl && <Link href={cashShiftsUrl} className={textLink}>{bangla ? 'ক্যাশ শিফট' : 'Cash shifts'}</Link>}
                {bankReconciliationUrl && <Link href={bankReconciliationUrl} className={textLink}>{bankReconciliationCopy[locale].title}</Link>}
                {incomeExpenseUrl && <Link href={incomeExpenseUrl} className={textLink}>{incomeExpenseCopy[locale].title}</Link>}
                {inventoryUrl && <Link href={inventoryUrl} className={textLink}>{bangla ? 'স্টক' : 'Stock'}</Link>}
                {managementUrl && <Link href={managementUrl} className={textLink}>{copy.settings}</Link>}
                {catalogUrl && <Link href={catalogUrl} className={textLink}>{bangla ? 'সার্ভিস ও দাম' : 'Services and pricing'}</Link>}
                {canManageSubscription && <Link href={links.subscription} className="inline-flex min-h-11 items-center font-semibold text-blue-800 hover:underline">{bangla ? 'দোকানের প্ল্যান' : 'Shop plans'}</Link>}
                <Link href={links.shopRegistration} className="inline-flex min-h-11 items-center font-semibold text-blue-800 hover:underline">
                    {bangla ? 'দোকান নিবন্ধন' : 'Shop registration'}
                </Link>
                {(canReviewShops || canManagePlans || canReviewBilling) && <Link href={links.platformHome} className={textLink}>{bangla ? 'প্ল্যাটফর্ম ড্যাশবোর্ড' : 'Platform dashboard'}</Link>}
                {canReviewShops && (
                    <Link href={links.platformShops} className="inline-flex min-h-11 items-center font-semibold text-blue-800 hover:underline">
                        {bangla ? 'দোকান যাচাই' : 'Shop verification'}
                    </Link>
                )}
                {canManagePlans && <Link href={links.platformPlans} className="inline-flex min-h-11 items-center font-semibold text-blue-800 hover:underline">{bangla ? 'প্ল্যান পরিচালনা' : 'Manage plans'}</Link>}
                {canReviewBilling && <Link href={links.platformBilling} className={textLink}>{bangla ? 'পেমেন্ট যাচাই' : 'Payment review'}</Link>}
                <Link href={links.logout} method="post" as="button" onBefore={() => router.clearHistory()} className="min-h-11 px-2 font-semibold text-blue-800 hover:underline">
                    {bangla ? 'লগআউট' : 'Sign out'}
                </Link>
            </div>
        </AccountLayout>
    );
}
