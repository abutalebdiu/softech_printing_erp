import { useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import { askConfirm } from '../layouts/confirm';
import { taka, type JobShop } from '../layouts/jobs';
import SalesInvoiceLayout from '../layouts/SalesInvoiceLayout';
import { fieldControl, fieldError, focusError, ManagementField } from '../layouts/ShopManagementLayout';
import { IconLabel } from '../layouts/ui';

type Props = { shop: JobShop; invoiceNumber: string; total: string; received: string; forJob: boolean; backUrl: string; postUrl: string };

const voidCopy = {
    bn: {
        title: 'বিল বাতিল করুন', back: 'বিলে ফিরুন', total: 'বিলের মোট', received: 'জমা আছে', reason: 'বাতিলের কারণ',
        effect: 'বিলটি মুছে যাবে না, “বাতিল” হিসেবে তালিকায় থাকবে। এর বিক্রি আজকের হিসাব থেকে বাদ যাবে।',
        job: 'বাতিলের পর এই কাজের নতুন বিল করা যাবে।',
        refundFirst: 'এই বিলে টাকা জমা আছে। আগে বিলের পাতায় প্রতিটি রসিদের ফেরত রেকর্ড করুন, তারপর বিল বাতিল করুন।',
        confirm: 'বিল বাতিল করুন', saving: 'বাতিল হচ্ছে…', ask: 'বিল :number বাতিল করবেন? পরে আর ফিরিয়ে আনা যাবে না।',
    },
    en: {
        title: 'Void invoice', back: 'Back to invoice', total: 'Invoice total', received: 'Money received', reason: 'Reason for voiding',
        effect: 'The invoice is not deleted: it stays in the list marked as void. Its sale is taken off today’s figures.',
        job: 'After voiding, this job can be billed again.',
        refundFirst: 'Money has been received on this invoice. Record a refund for each receipt on the invoice page first, then void it.',
        confirm: 'Void invoice', saving: 'Voiding…', ask: 'Void invoice :number? This cannot be undone.',
    },
};

export default function InvoiceVoid({ shop, invoiceNumber, total, received, forJob, backUrl, postUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = voidCopy[locale];
    const form = useForm({ reason: '' });
    const blocked = received !== '0.00';
    const reasonError = form.errors.reason ?? errors.reason;

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (form.processing || !(await askConfirm(copy.ask.replace(':number', invoiceNumber), { danger: true }))) return;
        form.post(postUrl, { onError: focusError });
    }

    return (
        <SalesInvoiceLayout shop={shop} title={copy.title} back={backUrl} backLabel={copy.back + ' · ' + invoiceNumber}>
            <dl className="space-y-2 rounded-xl border border-slate-200 p-3">
                <div className="flex flex-wrap justify-between gap-2"><dt>{copy.total}</dt><dd className="font-semibold"><bdi>{taka(total, locale)}</bdi></dd></div>
                {blocked && <div className="flex flex-wrap justify-between gap-2"><dt>{copy.received}</dt><dd className="font-semibold"><bdi>{taka(received, locale)}</bdi></dd></div>}
            </dl>
            {blocked ? <p className="mt-3 rounded-lg bg-amber-50 p-3 text-amber-950">{copy.refundFirst}</p> : (
                <form onSubmit={submit} className="mt-3 space-y-3 rounded-xl border border-slate-300 p-3">
                    <p className="text-sm text-slate-700">{copy.effect}{forJob && ' ' + copy.job}</p>
                    <ManagementField id="reason" label={copy.reason} error={reasonError}>
                        <input id="reason" required maxLength={255} className={fieldControl} value={form.data.reason} readOnly={form.processing}
                            {...fieldError('reason', reasonError)} onChange={(event) => form.setData('reason', event.currentTarget.value)} />
                    </ManagementField>
                    <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon="ban">{form.processing ? copy.saving : copy.confirm}</IconLabel></button>
                </form>
            )}
        </SalesInvoiceLayout>
    );
}
