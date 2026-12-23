import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { billingAmount, billingCopy, billingDate, billingInput, CouponLine, TermPeriod, type Locale, type Payment, type PaymentState } from '../layouts/BillingDetails';
import Pagination, { type Page } from '../layouts/Pagination';
import PlatformLayout from '../layouts/PlatformLayout';
import { Notice } from '../layouts/ui';

type ReviewPayment = Payment & { name_bn: string; name_en: string | null; shop_code: string; approveUrl: string | null; rejectUrl: string | null };
const states: PaymentState[] = ['pending', 'paid', 'rejected'];

function ReviewForm({ payment, locale }: { payment: ReviewPayment; locale: Locale }) {
    const labels = billingCopy[locale];
    const form = useForm({ confirmed_amount: '', verified: false });
    const amountId = 'amount-' + payment.id;
    const verifyId = 'verify-' + payment.id;

    if (!payment.approveUrl || !payment.rejectUrl) return null;
    const approveUrl = payment.approveUrl;

    function approve(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.post(approveUrl, {
            preserveScroll: true,
            onError: (errors) => document.getElementById(errors.verified ? verifyId : amountId)?.focus(),
        });
    }

    return (
        <form onSubmit={approve} className="mt-3 space-y-3">
            <div>
                <label className="block font-medium" htmlFor={amountId}>{labels.reviewAmount}</label>
                <input id={amountId} name="confirmed_amount" className={billingInput + ' max-w-xs'} required inputMode="decimal"
                    value={form.data.confirmed_amount} maxLength={19} aria-invalid={!!form.errors.confirmed_amount}
                    aria-describedby={form.errors.confirmed_amount ? amountId + '-error' : undefined}
                    onChange={(event) => form.setData('confirmed_amount', event.target.value)} />
                {form.errors.confirmed_amount && <p id={amountId + '-error'} className="mt-1 text-sm text-red-700" role="alert">{form.errors.confirmed_amount}</p>}
            </div>
            <label htmlFor={verifyId} className="flex min-h-11 cursor-pointer items-center gap-2">
                <input id={verifyId} name="verified" type="checkbox" required className="size-5 shrink-0 accent-blue-700" checked={form.data.verified}
                    aria-invalid={!!form.errors.verified} aria-describedby={form.errors.verified ? verifyId + '-error' : undefined}
                    onChange={(event) => form.setData('verified', event.target.checked)} />
                {labels.reviewed}
            </label>
            {form.errors.verified && <p id={verifyId + '-error'} className="text-sm text-red-700" role="alert">{form.errors.verified}</p>}
            <div className="flex flex-wrap gap-4">
                <button type="submit" className={primaryButton} disabled={form.processing}>{labels.approve}</button>
                <Link href={payment.rejectUrl} method="post" as="button" preserveScroll className={textLink}
                    onBefore={() => window.confirm(payment.reference + '\n' + labels.rejectPrompt)}>{labels.reject}</Link>
            </div>
        </form>
    );
}

export default function PlatformBilling({ state, payments }: { state: PaymentState; payments: Page<ReviewPayment> }) {
    const { locale, status, links, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const labels = billingCopy[locale];

    return (
        <PlatformLayout title={labels.review}>
            <nav aria-label={labels.history} className="mb-4 flex flex-wrap gap-x-4">
                {states.map((key) => <Link key={key} href={links.platformBilling} data={{ state: key }} aria-current={state === key ? 'page' : undefined}
                    className={textLink + ' aria-[current=page]:underline aria-[current=page]:underline-offset-4'}>{labels[key]}</Link>)}
            </nav>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            {errors.payment && <Notice tone="error" spaced>{errors.payment}</Notice>}
            {payments.data.length === 0 && <p className="rounded-lg border border-slate-200 bg-white p-4 text-slate-700">{labels.noPayments}</p>}
            <ul className="space-y-3">
                {payments.data.map((payment) => <li key={payment.id} className="rounded-xl border border-slate-200 bg-white p-4">
                    <h2 className="break-words text-lg font-semibold text-slate-950">{locale === 'bn' ? payment.name_bn : payment.name_en ?? payment.name_bn}</h2>
                    <p className="break-words text-sm text-slate-700">{payment.shop_code} · {billingDate(payment.submitted_at, locale)}</p>
                    <p className="mt-1 font-medium">{locale === 'bn' ? payment.terms.name_bn : payment.terms.name_en} · {billingAmount(payment.amount, locale)}</p>
                    <CouponLine coupon={payment.coupon} locale={locale} />
                    <p className="break-all text-sm text-slate-700">{labels.reference} · {payment.reference}</p>
                    <TermPeriod dates={payment} locale={locale} />
                    <ReviewForm payment={payment} locale={locale} />
                </li>)}
            </ul>
            <Pagination page={payments} locale={locale} />
        </PlatformLayout>
    );
}
