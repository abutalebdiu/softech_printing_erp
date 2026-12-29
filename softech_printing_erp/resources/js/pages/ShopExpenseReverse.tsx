import { useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import { askConfirm } from '../layouts/confirm';
import { expenseCopy, expenseDate, expenseMethods, type ExpenseMethod } from '../layouts/expenses';
import { taka, type JobShop } from '../layouts/jobs';
import SalesInvoiceLayout from '../layouts/SalesInvoiceLayout';
import { fieldControl, fieldError, focusError, ManagementField } from '../layouts/ShopManagementLayout';
import { IconLabel } from '../layouts/ui';

type Props = { shop: JobShop; number: string; description: string; date: string; method: ExpenseMethod; amount: string; indexUrl: string; postUrl: string };

const reverseCopy = {
    bn: {
        title: 'খরচ বাতিল করুন', reason: 'বাতিলের কারণ',
        effect: 'খরচটি মুছে যাবে না, “বাতিল” হিসেবে তালিকায় থাকবে। টাকাটি আজকের হিসাবে ফেরত আসবে।',
        cash: 'নগদ খরচ ছিল, তাই টাকাটি আজকের ক্যাশবুকে জমা হিসেবে দেখাবে।',
        owner: 'মালিকের টাকায় হওয়া খরচ ছিল, তাই ক্যাশবুকে কিছু বদলাবে না।',
        confirm: 'খরচ বাতিল করুন', saving: 'বাতিল হচ্ছে…', ask: 'খরচ :number বাতিল করবেন? পরে আর ফিরিয়ে আনা যাবে না।',
    },
    en: {
        title: 'Cancel expense', reason: 'Reason for cancelling',
        effect: 'The expense is not deleted: it stays in the list marked as cancelled. The money is put back in today’s figures.',
        cash: 'It was paid in cash, so today’s cashbook shows the money coming back.',
        owner: 'It was paid with the owner’s money, so the cashbook does not change.',
        confirm: 'Cancel expense', saving: 'Cancelling…', ask: 'Cancel expense :number? This cannot be undone.',
    },
};

export default function ShopExpenseReverse({ shop, number, description, date, method, amount, indexUrl, postUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = reverseCopy[locale];
    const form = useForm({ reason: '' });
    const reasonError = form.errors.reason ?? errors.reason;

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (form.processing || !(await askConfirm(copy.ask.replace(':number', number), { danger: true }))) return;
        form.post(postUrl, { onError: focusError });
    }

    return (
        <SalesInvoiceLayout shop={shop} title={copy.title} back={indexUrl} backLabel={expenseCopy[locale].back}>
            <div className="space-y-1 rounded-xl border border-slate-200 p-3">
                <p className="font-semibold">{number} · {expenseMethods[locale][method]}</p>
                <p className="wrap-anywhere">{description}</p>
                <p className="flex flex-wrap justify-between gap-2">
                    <time className="text-slate-700" dateTime={date}>{expenseDate(date, locale)}</time>
                    <bdi className="font-semibold">{taka(amount, locale)}</bdi>
                </p>
            </div>
            <form onSubmit={submit} className="mt-3 space-y-3 rounded-xl border border-slate-300 p-3">
                <p className="text-sm text-slate-700">{copy.effect}{method === 'cash' && ' ' + copy.cash}{method === 'owner' && ' ' + copy.owner}</p>
                <ManagementField id="reason" label={copy.reason} error={reasonError}>
                    <input id="reason" required maxLength={255} className={fieldControl} value={form.data.reason} readOnly={form.processing}
                        {...fieldError('reason', reasonError)} onChange={(event) => form.setData('reason', event.currentTarget.value)} />
                </ManagementField>
                <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon="restore">{form.processing ? copy.saving : copy.confirm}</IconLabel></button>
            </form>
        </SalesInvoiceLayout>
    );
}
