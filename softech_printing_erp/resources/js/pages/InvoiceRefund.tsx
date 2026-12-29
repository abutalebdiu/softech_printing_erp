import { useForm, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import { jobButton, taka, type JobShop } from '../layouts/jobs';
import SalesInvoiceLayout, { paymentMethods, type PaymentMethod } from '../layouts/SalesInvoiceLayout';
import { fieldControl, fieldError, ManagementField } from '../layouts/ShopManagementLayout';
import { IconLabel } from '../layouts/ui';

type Props = {
    shop: JobShop; invoiceNumber: string; receiptNumber: string; method: PaymentMethod;
    available: string; submission: string; backUrl: string; postUrl: string;
};

const refundCopy = {
    bn: {
        title: 'ফেরত রেকর্ড করুন', back: 'বিলে ফিরুন', remaining: 'ফেরতযোগ্য টাকা', full: 'পুরো ফেরতযোগ্য টাকা বসান',
        amount: 'ফেরতের পরিমাণ (৳)', reference: 'ফেরতের লেনদেনের রেফারেন্স', review: 'ফেরতের তথ্য দেখুন',
        confirm: 'ফেরত রেকর্ড নিশ্চিত করুন', saving: 'ফেরত রেকর্ড হচ্ছে…', edit: 'তথ্য বদলান',
        empty: 'এই রসিদের পুরো টাকা ফেরত রেকর্ড হয়েছে।',
        instruction: 'গ্রাহককে টাকা ফেরত দেওয়ার পর এখানে রেকর্ড করুন। ফেরতের পরিমাণ বিলের বাকি হিসেবে যোগ হবে।',
    },
    en: {
        title: 'Record refund', back: 'Back to invoice', remaining: 'Refundable amount', full: 'Use refundable amount',
        amount: 'Refund amount (BDT)', reference: 'Refund transaction reference', review: 'Review refund',
        confirm: 'Confirm refund record', saving: 'Recording refund…', edit: 'Edit details',
        empty: 'This receipt has been fully refunded.',
        instruction: 'Record this after returning the money to the customer. The refund amount will be added to the invoice balance.',
    },
};

export default function InvoiceRefund({ shop, invoiceNumber, receiptNumber, method, available, submission, backUrl, postUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = refundCopy[locale];
    const digital = method !== 'cash';
    const [reviewing, setReviewing] = useState(false);
    const form = useForm({ amount: '', reference: '', idempotency_key: submission });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (form.processing) return;
        if (!reviewing) {
            setReviewing(true);
            return;
        }
        form.post(postUrl, { onError: () => setReviewing(false) });
    }

    return (
        <SalesInvoiceLayout shop={shop} title={copy.title} error={errors.refund ?? errors.idempotency_key} back={backUrl} backLabel={copy.back + ' · ' + invoiceNumber}>
            <div className="space-y-2 rounded-xl border border-slate-200 p-3">
                <p className="font-semibold">{receiptNumber} · {paymentMethods[locale][method]}</p>
                <p className="flex flex-wrap justify-between gap-2">{copy.remaining}<bdi>{taka(available, locale)}</bdi></p>
            </div>
            {available === '0.00' ? <p>{copy.empty}</p> : (
                <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-300 p-3">
                    <p className="text-sm text-slate-700">{copy.instruction}</p>
                    {reviewing ? (
                        <dl className="space-y-2">
                            <div className="flex flex-wrap justify-between gap-2"><dt>{copy.amount}</dt><dd><bdi>{form.data.amount}</bdi></dd></div>
                            {digital && <div className="flex flex-wrap justify-between gap-2"><dt>{copy.reference}</dt><dd className="wrap-anywhere"><bdi>{form.data.reference}</bdi></dd></div>}
                        </dl>
                    ) : (
                        <>
                            <ManagementField id="refund-amount" label={copy.amount} error={form.errors.amount}>
                                <input id="refund-amount" required inputMode="decimal" maxLength={19} className={fieldControl} value={form.data.amount}
                                    {...fieldError('refund-amount', form.errors.amount)} onChange={(event) => form.setData('amount', event.currentTarget.value)} />
                            </ManagementField>
                            <button type="button" className={jobButton} onClick={() => form.setData('amount', available)}><IconLabel icon="cash">{copy.full}</IconLabel></button>
                            {digital && <ManagementField id="refund-reference" label={copy.reference} error={form.errors.reference}>
                                <input id="refund-reference" required maxLength={120} autoComplete="off" className={fieldControl} value={form.data.reference}
                                    {...fieldError('refund-reference', form.errors.reference)} onChange={(event) => form.setData('reference', event.currentTarget.value)} />
                            </ManagementField>}
                        </>
                    )}
                    <div className="flex flex-wrap gap-2">
                        <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon={reviewing ? 'check' : 'eye'}>{form.processing ? copy.saving : reviewing ? copy.confirm : copy.review}</IconLabel></button>
                        {reviewing && <button type="button" className={jobButton} disabled={form.processing} onClick={() => setReviewing(false)}><IconLabel icon="pen">{copy.edit}</IconLabel></button>}
                    </div>
                </form>
            )}
        </SalesInvoiceLayout>
    );
}
