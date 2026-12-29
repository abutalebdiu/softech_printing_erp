import { useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import { askConfirm } from '../layouts/confirm';
import { expenseDate } from '../layouts/expenses';
import InventoryLayout, { inventoryCopy, inventoryQuantity, type InventoryLinks, type StockUnit } from '../layouts/inventory';
import { jobCopy, taka, type JobShop } from '../layouts/jobs';
import { fieldControl, fieldError, focusError, ManagementField, shopName, type Names } from '../layouts/ShopManagementLayout';
import { IconLabel, StatusBadge } from '../layouts/ui';

type Item = Names & { id: number; sku: string; unit: StockUnit; quantity: string; unitCost: string; total: string };
type Props = { shop: JobShop; nav: InventoryLinks; branchId: number; number: string; supplier: string; reference: string | null; date: string; total: string; items: Item[];
    voided: { reason: string; date: string } | null; voidUrl: string | null };

const voidCopy = {
    bn: {
        void: 'বাতিল', on: ':date তারিখে বাতিল হয়েছে।', reason: 'বাতিলের কারণ', title: 'ভুল রসিদ? বাতিল করুন',
        effect: 'রসিদটি মুছে যাবে না, “বাতিল” হিসেবে থাকবে। এর পণ্য স্টক থেকে বাদ যাবে, আর রিপোর্টের ক্রয়ে ধরা হবে না।',
        confirm: 'রসিদ বাতিল করুন', saving: 'বাতিল হচ্ছে…', ask: 'রসিদ :number বাতিল করবেন? পরে আর ফিরিয়ে আনা যাবে না।',
    },
    en: {
        void: 'Void', on: 'Voided on :date.', reason: 'Reason for voiding', title: 'Wrong receipt? Void it',
        effect: 'The receipt is not deleted: it stays marked as void. Its goods leave stock and it is no longer counted in the purchases of the reports.',
        confirm: 'Void receipt', saving: 'Voiding…', ask: 'Void receipt :number? This cannot be undone.',
    },
};

export default function PurchaseReceipt({ shop, nav, branchId, number, supplier, reference, date, total, items, voided, voidUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = inventoryCopy[locale];
    const words = voidCopy[locale];

    return (
        <InventoryLayout shop={shop} nav={nav} tab="purchases" back={nav.purchases} title={number} error={errors.branch_id}>
            <p className="break-words font-semibold">{supplier} · <time dateTime={date}>{expenseDate(date, locale)}</time></p>
            {reference && <p className="break-words"><bdi>{reference}</bdi></p>}
            {voided && (
                <div className="my-3 rounded-xl border border-slate-300 p-3">
                    <StatusBadge tone="danger">{words.void}</StatusBadge>
                    <p className="mt-2">{words.on.replace(':date', expenseDate(voided.date, locale))}</p>
                    <p className="wrap-anywhere">{words.reason}: {voided.reason}</p>
                </div>
            )}
            <section className="my-4 rounded-xl border border-slate-200 p-3">
                <h2 className="font-semibold">{copy.purchaseItems}</h2>
                <ul className="divide-y divide-slate-200">
                    {items.map((item) => <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2">
                        <div className="min-w-0">
                            <p className="wrap-anywhere font-semibold">{shopName(item, locale)} · {item.sku}</p>
                            <p className="text-sm text-slate-700">{inventoryQuantity(item.quantity, locale)} {copy.units[item.unit]} × {taka(item.unitCost, locale)}</p>
                        </div>
                        <bdi className="font-semibold">{taka(item.total, locale)}</bdi>
                    </li>)}
                </ul>
                <p className="flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-3 font-semibold">
                    <span>{jobCopy[locale].amount}</span><bdi>{taka(total, locale)}</bdi>
                </p>
            </section>
            {voidUrl !== null && <VoidForm branchId={branchId} number={number} url={voidUrl} />}
        </InventoryLayout>
    );
}

function VoidForm({ branchId, number, url }: { branchId: number; number: string; url: string }) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const words = voidCopy[locale];
    const form = useForm({ branch_id: branchId, reason: '' });
    const reasonError = form.errors.reason ?? errors.reason;

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (form.processing || !(await askConfirm(words.ask.replace(':number', number), { danger: true }))) return;
        form.post(url, { onError: focusError });
    }

    return (
        <details className="rounded-xl border border-slate-300 p-3" open={reasonError !== undefined}>
            <summary className="min-h-11 cursor-pointer content-center font-semibold">{words.title}</summary>
            <form onSubmit={submit} className="space-y-3 pt-2">
                <p className="text-sm text-slate-700">{words.effect}</p>
                <ManagementField id="reason" label={words.reason} error={reasonError}>
                    <input id="reason" required maxLength={200} className={fieldControl} value={form.data.reason} readOnly={form.processing}
                        {...fieldError('reason', reasonError)} onChange={(event) => form.setData('reason', event.currentTarget.value)} />
                </ManagementField>
                <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon="ban">{form.processing ? words.saving : words.confirm}</IconLabel></button>
            </form>
        </details>
    );
}
