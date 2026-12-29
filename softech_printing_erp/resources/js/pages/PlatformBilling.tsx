import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { billingAmount, billingCopy, billingDate, billingInput, CouponLine, SenderLine, TermPeriod, type Locale, type Payment, type PaymentState } from '../layouts/BillingDetails';
import { ListTools } from '../layouts/DataTable';
import Pagination, { type Page } from '../layouts/Pagination';
import PlatformLayout from '../layouts/PlatformLayout';
import { tableCopy, type ListQuery } from '../layouts/table';
import { chipLink, EmptyState, Notice, IconLabel } from '../layouts/ui';
import { ConfirmPost } from '../layouts/ConfirmHost';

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
                <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon="check">{labels.approve}</IconLabel></button>
                <ConfirmPost href={payment.rejectUrl} preserveScroll className={textLink} message={payment.reference + '\n' + labels.rejectPrompt}><IconLabel icon="close">{labels.reject}</IconLabel></ConfirmPost>
            </div>
        </form>
    );
}

type Instructions = { published: boolean; url: string | null };

export default function PlatformBilling({ state, payments, query, instructions }: { state: PaymentState; payments: Page<ReviewPayment>; query: ListQuery; instructions: Instructions }) {
    const { locale, status, links, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const labels = billingCopy[locale];

    return (
        <PlatformLayout title={labels.review}>
            <nav aria-label={labels.history} className="mb-4 flex flex-wrap gap-2">
                {states.map((key) => <Link key={key} href={links.platformBilling} data={{ state: key }} aria-current={state === key ? 'page' : undefined}
                    className={chipLink}><IconLabel icon={({ pending: 'clock', paid: 'check', rejected: 'ban' } as const)[key]}>{labels[key]}</IconLabel></Link>)}
            </nav>
            <div className="mb-4 rounded-card border border-line bg-white p-3">
                <p>
                    {instructions.published
                        ? (locale === 'bn' ? 'দোকানগুলো টাকা পাঠানোর নির্দেশনা দেখতে পাচ্ছে।' : 'Shops can see where to send the money.')
                        : (locale === 'bn' ? 'দোকানগুলো এখনো জানে না টাকা কোথায় পাঠাবে। “payment-instructions” নামে পাতাটি প্রকাশ করুন।' : 'Shops cannot see where to send money yet. Publish the page named “payment-instructions”.')}
                </p>
                {instructions.url && <Link href={instructions.url} className={textLink}><IconLabel icon="file">{locale === 'bn' ? 'নির্দেশনার পাতা' : 'Instructions page'}</IconLabel></Link>}
            </div>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            {errors.payment && <Notice tone="error" spaced>{errors.payment}</Notice>}
            <ListTools label={locale === 'bn' ? 'পেমেন্ট খুঁজুন' : 'Find a payment'} hint={locale === 'bn' ? 'TrxID, নম্বর বা দোকানের নাম' : 'TrxID, number or shop name'}
                query={query} total={payments.total ?? payments.data.length} />
            {payments.data.length === 0 && <EmptyState message={query.q !== '' ? tableCopy[locale].noMatch : labels.noPayments} />}
            <ul className="grid items-start gap-3 xl:grid-cols-2">
                {payments.data.map((payment) => <li key={payment.id} className="min-w-0 rounded-card border border-line bg-white p-4">
                    <h2 className="mb-2 border-b-2 border-dashed border-line pb-2 text-lg font-bold break-words">{locale === 'bn' ? payment.name_bn : payment.name_en ?? payment.name_bn}</h2>
                    <p className="break-words text-sm text-muted">{payment.shop_code} · {billingDate(payment.submitted_at, locale)}</p>
                    <p className="mt-1 font-medium">{locale === 'bn' ? payment.terms.name_bn : payment.terms.name_en} · {billingAmount(payment.amount, locale)}</p>
                    <CouponLine coupon={payment.coupon} locale={locale} />
                    <SenderLine payment={payment} locale={locale} />
                    <p className="break-all text-sm text-slate-700">{labels.reference} · {payment.reference}</p>
                    <TermPeriod dates={payment} locale={locale} />
                    <ReviewForm payment={payment} locale={locale} />
                </li>)}
            </ul>
            <Pagination page={payments} locale={locale} />
        </PlatformLayout>
    );
}
