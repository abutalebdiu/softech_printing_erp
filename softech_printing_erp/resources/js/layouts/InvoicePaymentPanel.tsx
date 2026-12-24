import { Link, useForm, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from './AccountLayout';
import { jobButton, jobDate, taka } from './jobs';
import Pagination, { type Page } from './Pagination';
import { printCopy } from './InvoicePrint';
import { paymentMethods, salesCopy, type PaymentMethod } from './SalesInvoiceLayout';
import { fieldControl, fieldError, ManagementField } from './ShopManagementLayout';

type Transaction = {
    number: string; method: PaymentMethod; reference: string | null; amount: string; paidAt: string;
    direction: 'receipt' | 'refund'; receiptNumber: string | null; refundUrl: string | null;
};
type Payment = { received: string; due: string; postUrl: string | null; submission: string | null; history: Page<Transaction> };
type Locale = 'bn' | 'en';

const paymentCopy = {
    bn: {
        received: 'ফেরত বাদে জমা', settled: 'বাকি নেই', receive: 'টাকা নিন', amount: 'জমার পরিমাণ (৳)', full: 'পুরো বাকি বসান',
        method: 'পেমেন্টের মাধ্যম', reference: 'লেনদেনের রেফারেন্স', review: 'জমার তথ্য দেখুন', confirm: 'জমা নিশ্চিত করুন',
        saving: 'জমা হচ্ছে…', edit: 'তথ্য বদলান', history: 'পেমেন্টের তালিকা', refund: 'ফেরত রেকর্ড করুন', original: 'মূল রসিদ',
    },
    en: {
        received: 'Net received', settled: 'No balance due', receive: 'Receive payment', amount: 'Amount received (BDT)', full: 'Use full balance',
        method: 'Payment method', reference: 'Transaction reference', review: 'Review payment', confirm: 'Confirm payment',
        saving: 'Recording…', edit: 'Edit details', history: 'Payment history', refund: 'Record refund', original: 'Original receipt',
    },
};

export default function InvoicePaymentPanel({ payment, locale, onPrint }: { payment: Payment; locale: Locale; onPrint?: (entry: Transaction) => void }) {
    const copy = paymentCopy[locale];

    return (
        <div className="space-y-4">
            <dl className="space-y-2 rounded-xl border border-slate-200 p-3">
                <div className="flex flex-wrap justify-between gap-2"><dt>{copy.received}</dt><dd><bdi>{taka(payment.received, locale)}</bdi></dd></div>
                <div className="flex flex-wrap justify-between gap-2 font-semibold">
                    <dt>{salesCopy[locale].due}</dt><dd>{payment.due === '0.00' ? copy.settled : <bdi>{taka(payment.due, locale)}</bdi>}</dd>
                </div>
            </dl>
            {payment.postUrl && payment.submission && (
                <ReceivePaymentForm key={payment.received} locale={locale} due={payment.due} url={payment.postUrl} submission={payment.submission} />
            )}
            {payment.history.data.length > 0 && (
                <section className="rounded-xl border border-slate-200 p-3">
                    <h2 className="font-semibold">{copy.history}</h2>
                    <ul className="divide-y divide-slate-200">
                        {payment.history.data.map((entry) => <li key={entry.number} className="flex flex-wrap justify-between gap-2 py-2">
                            <div className="min-w-0">
                                <p className="font-medium">{entry.number} · {paymentMethods[locale][entry.method]}</p>
                                <p className="text-sm text-slate-700"><time dateTime={entry.paidAt}>{jobDate(entry.paidAt, locale)}</time></p>
                                {entry.receiptNumber && <p className="text-sm text-slate-700">{copy.original} · {entry.receiptNumber}</p>}
                                {entry.reference && <p className="break-words text-sm text-slate-700">{copy.reference} · <bdi>{entry.reference}</bdi></p>}
                            </div>
                            <div className="flex flex-col items-start gap-1">
                                <bdi className="font-semibold">{taka(entry.direction === 'refund' ? '-' + entry.amount : entry.amount, locale)}</bdi>
                                {onPrint && <button type="button" className={textLink} onClick={() => onPrint(entry)}>{printCopy[locale].printReceipt}</button>}
                                {entry.refundUrl && <Link href={entry.refundUrl} className={textLink}>{copy.refund}</Link>}
                            </div>
                        </li>)}
                    </ul>
                    <Pagination page={payment.history} locale={locale} />
                </section>
            )}
        </div>
    );
}

function ReceivePaymentForm({ locale, due, url, submission }: { locale: Locale; due: string; url: string; submission: string }) {
    const copy = paymentCopy[locale];
    const [reviewing, setReviewing] = useState(false);
    const { errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const generalError = errors.payment ?? errors.idempotency_key;
    const form = useForm<{ amount: string; method: PaymentMethod; reference: string; idempotency_key: string }>({
        amount: '', method: 'cash', reference: '', idempotency_key: submission,
    });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (form.processing) return;
        if (!reviewing) {
            setReviewing(true);
            return;
        }
        form.post(url, { preserveScroll: true, onError: () => setReviewing(false) });
    }

    return (
        <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-300 p-3">
            <h2 className="font-semibold">{copy.receive}</h2>
            {generalError && <p role="alert" className="text-red-800">{generalError}</p>}
            {reviewing ? (
                <dl className="space-y-2">
                    <div className="flex flex-wrap justify-between gap-2"><dt>{copy.amount}</dt><dd><bdi>{form.data.amount}</bdi></dd></div>
                    <div className="flex flex-wrap justify-between gap-2"><dt>{copy.method}</dt><dd>{paymentMethods[locale][form.data.method]}</dd></div>
                    {form.data.method !== 'cash' && <div className="flex flex-wrap justify-between gap-2"><dt>{copy.reference}</dt><dd className="break-words"><bdi>{form.data.reference}</bdi></dd></div>}
                </dl>
            ) : (
                <>
                    <ManagementField id="amount" label={copy.amount} error={form.errors.amount}>
                        <input id="amount" required inputMode="decimal" maxLength={19} className={fieldControl} value={form.data.amount}
                            {...fieldError('amount', form.errors.amount)} onChange={(event) => form.setData('amount', event.currentTarget.value)} />
                    </ManagementField>
                    <button type="button" className={jobButton} onClick={() => form.setData('amount', due)}>{copy.full}</button>
                    <ManagementField id="method" label={copy.method} error={form.errors.method}>
                        <select id="method" className={fieldControl} value={form.data.method} {...fieldError('method', form.errors.method)}
                            onChange={(event) => form.setData({ ...form.data, method: event.currentTarget.value as PaymentMethod, reference: '' })}>
                            {Object.entries(paymentMethods[locale]).map(([method, label]) => <option key={method} value={method}>{label}</option>)}
                        </select>
                    </ManagementField>
                    {form.data.method !== 'cash' && <ManagementField id="reference" label={copy.reference} error={form.errors.reference}>
                        <input id="reference" required maxLength={120} autoComplete="off" className={fieldControl} value={form.data.reference}
                            {...fieldError('reference', form.errors.reference)} onChange={(event) => form.setData('reference', event.currentTarget.value)} />
                    </ManagementField>}
                </>
            )}
            <div className="flex flex-wrap gap-2">
                <button type="submit" className={primaryButton} disabled={form.processing}>{form.processing ? copy.saving : reviewing ? copy.confirm : copy.review}</button>
                {reviewing && <button type="button" className={jobButton} disabled={form.processing} onClick={() => setReviewing(false)}>{copy.edit}</button>}
            </div>
        </form>
    );
}

export type { Payment, Transaction };
