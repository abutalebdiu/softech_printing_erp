import { useForm, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import DataTable, { type Column } from '../layouts/DataTable';
import { expenseCopy, expenseDate } from '../layouts/expenses';
import { jobButton, jobDate, taka, type JobShop } from '../layouts/jobs';
import { LinkButton } from '../layouts/page';
import Pagination, { type Page } from '../layouts/Pagination';
import SalesInvoiceLayout from '../layouts/SalesInvoiceLayout';
import { fieldControl, fieldError, ManagementField } from '../layouts/ShopManagementLayout';
import { IconLabel } from '../layouts/ui';

type Locale = 'bn' | 'en';
type Totals = { opening: string; received: string; spent: string; expected: string };
type ClosedShift = { id: number; cashier: string; openedAt: string; closedAt: string; counted: string; difference: string; totals: Totals };
type ActiveShift = { id: number; cashier: string; openedAt: string; totals: Totals; closeUrl: string | null };
type Props = {
    shop: JobShop; date: string; today: string; branchId: number; submission: string | null;
    active: ActiveShift | null; otherActiveUrl: string | null; history: Page<ClosedShift>;
    dayTotals: { received: string; spent: string }; finalizedAt: string | null;
    indexUrl: string; cashbookUrl: string; openUrl: string | null; finalizeUrl: string | null;
};

const shiftCopy = {
    bn: {
        title: 'ক্যাশ শিফট', open: 'শিফট খুলুন', close: 'শিফট বন্ধ করুন', active: 'চালু শিফট', history: 'বন্ধ শিফটের তালিকা',
        opening: 'শিফট শুরুর নগদ', received: 'নগদ জমা', spent: 'নগদ খরচ', expected: 'থাকার কথা', counted: 'গোনা নগদ',
        difference: 'পার্থক্য', daily: 'দিনের নগদ হিসাব', finalized: 'দিনের নগদ হিসাব বন্ধ হয়েছে', finalize: 'দিনের হিসাব বন্ধ করুন',
        review: 'তথ্য দেখে নিন', confirmOpen: 'শিফট খোলা নিশ্চিত করুন', confirmClose: 'শিফট বন্ধ নিশ্চিত করুন',
        confirmDay: 'দিন বন্ধ নিশ্চিত করুন', edit: 'ফিরে যান', saving: 'সংরক্ষণ হচ্ছে…',
        afterClose: 'দিন বন্ধের পরে এই তারিখে নগদ লেনদেন জমা দেওয়া যাবে না।', otherActive: 'চালু শিফট দেখুন',
        noShifts: 'এই তারিখে কোনো শিফট খোলা হয়নি।', cashier: 'ক্যাশিয়ার',
    },
    en: {
        title: 'Cash shifts', open: 'Open shift', close: 'Close shift', active: 'Active shift', history: 'Closed shifts',
        opening: 'Opening cash', received: 'Cash received', spent: 'Cash spent', expected: 'Expected cash', counted: 'Counted cash',
        difference: 'Difference', daily: 'Daily cash totals', finalized: 'Cash day closed', finalize: 'Close the cash day',
        review: 'Review details', confirmOpen: 'Confirm opening', confirmClose: 'Confirm shift close', confirmDay: 'Confirm day close',
        edit: 'Go back', saving: 'Saving…', afterClose: 'Closing locks the cash entries for this date.', otherActive: 'View the active shift',
        noShifts: 'No shift has been opened for this date.', cashier: 'Cashier',
    },
};

export default function CashShifts({ shop, date, today, branchId, submission, active, otherActiveUrl, history, dayTotals, finalizedAt, indexUrl, cashbookUrl, openUrl, finalizeUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = shiftCopy[locale];
    const dates = expenseCopy[locale];
    const form = useForm({ date });

    function selectDate(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.get(indexUrl);
    }

    const money = (value: string) => <bdi className="whitespace-nowrap">{taka(value, locale)}</bdi>;
    const historyColumns: Column<ClosedShift>[] = [
        {
            id: 'cashier', header: copy.cashier,
            cell: (shift) => <>
                <span className="block wrap-anywhere font-medium">{shift.cashier}</span>
                <span className="block text-sm text-slate-700">
                    <time dateTime={shift.openedAt}>{jobDate(shift.openedAt, locale)}</time> – <time dateTime={shift.closedAt}>{jobDate(shift.closedAt, locale)}</time>
                </span>
            </>,
        },
        { id: 'opening', header: copy.opening, end: true, cell: (shift) => money(shift.totals.opening) },
        { id: 'received', header: copy.received, end: true, cell: (shift) => money(shift.totals.received) },
        { id: 'spent', header: copy.spent, end: true, cell: (shift) => money(shift.totals.spent) },
        { id: 'expected', header: copy.expected, end: true, cell: (shift) => money(shift.totals.expected) },
        { id: 'counted', header: copy.counted, end: true, cell: (shift) => money(shift.counted) },
        { id: 'difference', header: copy.difference, end: true, cell: (shift) => <strong>{money(shift.difference)}</strong> },
    ];

    return (
        <SalesInvoiceLayout shop={shop} title={copy.title} error={errors.shift ?? errors.branch_id ?? errors.date ?? errors.idempotency_key ?? errors.expected} actions={<>
            <LinkButton href={cashbookUrl} icon="book">{dates.cashbook}</LinkButton>
            {otherActiveUrl && <LinkButton href={otherActiveUrl} icon="clock">{copy.otherActive}</LinkButton>}
        </>}>
            <form onSubmit={selectDate} className="mb-4 flex flex-wrap items-end gap-3">
                <ManagementField id="date" label={dates.date}>
                    <input id="date" required type="date" max={today} className={fieldControl} value={form.data.date}
                        onChange={(event) => form.setData('date', event.currentTarget.value)} />
                </ManagementField>
                <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon="calendar">{dates.showDay}</IconLabel></button>
            </form>
            <div className="space-y-4">
                {openUrl && submission && <AmountForm key={date} locale={locale} url={openUrl} branchId={branchId} date={date} submission={submission} />}
                {active && <section className="space-y-3 rounded-xl border border-slate-200 p-3">
                    <h2 className="font-semibold">{copy.active}</h2>
                    <p className="break-words">{active.cashier} · <time dateTime={active.openedAt}>{jobDate(active.openedAt, locale)}</time></p>
                    <ShiftTotals totals={active.totals} locale={locale} />
                    {active.closeUrl && <AmountForm key={active.id + ':' + active.totals.expected} locale={locale} url={active.closeUrl}
                        branchId={branchId} date={date} expected={active.totals.expected} />}
                </section>}
                <section className="space-y-3 rounded-xl border border-slate-200 p-3">
                    <h2 className="font-semibold">{copy.daily} · {expenseDate(date, locale)}</h2>
                    <ShiftTotals locale={locale} totals={dayTotals} />
                    {finalizedAt && <p className="font-semibold text-emerald-900">{copy.finalized} · <time dateTime={finalizedAt}>{jobDate(finalizedAt, locale)}</time></p>}
                    {finalizeUrl && <FinalizeForm key={finalizeUrl} url={finalizeUrl} locale={locale} />}
                    {!active && history.data.length === 0 && <p>{copy.noShifts}</p>}
                </section>
                {history.data.length > 0 && <section className="rounded-xl border border-slate-200 p-3">
                    <h2 className="font-semibold">{copy.history}</h2>
                    <div className="mt-2">
                        <DataTable caption={copy.history} columns={historyColumns} rows={history.data} rowKey={(shift) => shift.id} />
                    </div>
                    <Pagination page={history} locale={locale} />
                </section>}
            </div>
        </SalesInvoiceLayout>
    );
}

function ShiftTotals({ locale, totals }: { locale: Locale; totals: Partial<Totals & { counted: string; difference: string }> }) {
    const copy = shiftCopy[locale];

    return <dl className="grid grid-cols-2 gap-3">
        {Object.entries(totals).map(([label, amount]) => <div key={label}>
            <dt className="text-sm text-slate-700">{copy[label as keyof typeof totals]}</dt>
            <dd className="wrap-anywhere font-semibold"><bdi>{taka(amount, locale)}</bdi></dd>
        </div>)}
    </dl>;
}

function AmountForm({ locale, url, branchId, date, submission, expected }: {
    locale: Locale; url: string; branchId: number; date: string; submission?: string; expected?: string;
}) {
    const copy = shiftCopy[locale];
    const closing = expected !== undefined;
    const label = closing ? copy.counted : copy.opening;
    const [reviewing, setReviewing] = useState(false);
    const form = useForm({ branch_id: branchId, date, idempotency_key: submission ?? '', expected: expected ?? '', amount: '' });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (form.processing) return;
        if (!reviewing) {
            setReviewing(true);
            return;
        }
        form.post(url, { preserveScroll: true, onError: () => setReviewing(false) });
    }

    return <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-300 p-3">
        <h2 className="font-semibold">{closing ? copy.close : copy.open}</h2>
        {reviewing ? <p>{label} · <bdi>৳{form.data.amount}</bdi></p> : (
            <ManagementField id="shift-amount" label={label} error={form.errors.amount}>
                <input id="shift-amount" required inputMode="decimal" maxLength={19} className={fieldControl} value={form.data.amount}
                    {...fieldError('shift-amount', form.errors.amount)} onChange={(event) => form.setData('amount', event.currentTarget.value)} />
            </ManagementField>
        )}
        <div className="flex flex-wrap gap-2">
            <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon={reviewing ? 'check' : 'eye'}>
                {form.processing ? copy.saving : reviewing ? (closing ? copy.confirmClose : copy.confirmOpen) : copy.review}
            </IconLabel></button>
            {reviewing && <button type="button" className={jobButton} disabled={form.processing} onClick={() => setReviewing(false)}><IconLabel icon="pen">{copy.edit}</IconLabel></button>}
        </div>
    </form>;
}

function FinalizeForm({ url, locale }: { url: string; locale: Locale }) {
    const copy = shiftCopy[locale];
    const [confirming, setConfirming] = useState(false);
    const form = useForm({});

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (confirming && !form.processing) form.post(url, { preserveScroll: true, onError: () => setConfirming(false) });
    }

    return confirming ? <form onSubmit={submit} className="space-y-3">
        <p>{copy.afterClose}</p>
        <div className="flex flex-wrap gap-2">
            <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon="check">{form.processing ? copy.saving : copy.confirmDay}</IconLabel></button>
            <button type="button" className={jobButton} onClick={() => setConfirming(false)} disabled={form.processing}><IconLabel icon="pen">{copy.edit}</IconLabel></button>
        </div>
    </form> : <button type="button" className={jobButton} onClick={() => setConfirming(true)}><IconLabel icon="lock">{copy.finalize}</IconLabel></button>;
}
