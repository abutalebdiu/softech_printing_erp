import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import DataTable, { type Column } from '../layouts/DataTable';
import { expenseCopy } from '../layouts/expenses';
import { taka, type JobShop } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import SalesInvoiceLayout from '../layouts/SalesInvoiceLayout';
import { fieldControl, ManagementField } from '../layouts/ShopManagementLayout';
import { IconLabel } from '../layouts/ui';

type Entry = { number: string; description: string | null; direction: 'in' | 'out'; type: string; amount: string };
type Props = {
    shop: JobShop; date: string; today: string; indexUrl: string; expensesUrl: string | null; shiftsUrl: string; excelUrl: string | null;
    totals: { opening: string; received: string; spent: string; closing: string }; entries: Page<Entry>;
};

export default function Cashbook({ shop, date, today, indexUrl, expensesUrl, shiftsUrl, excelUrl, totals, entries }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = expenseCopy[locale];
    const form = useForm({ date });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.get(indexUrl);
    }

    const words = locale === 'bn' ? { number: 'নম্বর', kind: 'ধরন', amount: 'পরিমাণ', description: 'বিবরণ' } : { number: 'Number', kind: 'Type', amount: 'Amount', description: 'Description' };
    const columns: Column<Entry>[] = [
        { id: 'number', header: words.number, cell: (entry) => <bdi className="whitespace-nowrap font-semibold">{entry.number}</bdi> },
        {
            id: 'kind', header: words.kind,
            cell: (entry) => entry.type === 'refund' ? copy.refund : entry.type === 'expense_reversal' ? copy.reversal : entry.direction === 'in' ? copy.receipt : copy.expense,
        },
        { id: 'description', header: words.description, cell: (entry) => <span className="wrap-anywhere">{entry.description ?? '—'}</span> },
        {
            id: 'amount', header: words.amount, end: true,
            cell: (entry) => <bdi className="whitespace-nowrap font-semibold">{taka(entry.direction === 'out' ? '-' + entry.amount : entry.amount, locale)}</bdi>,
        },
    ];

    return (
        <SalesInvoiceLayout shop={shop} title={copy.cashbook} error={errors.date}>
            <nav aria-label={copy.cashbook} className="flex flex-wrap gap-x-4">
                {expensesUrl && <Link href={expensesUrl} className={textLink}>{copy.title}</Link>}
                <Link href={shiftsUrl} className={textLink}>{locale === 'bn' ? 'ক্যাশ শিফট' : 'Cash shifts'}</Link>
                {excelUrl && <a href={excelUrl} className={textLink} download><IconLabel icon="download">{copy.excel}</IconLabel></a>}
            </nav>
            <form onSubmit={submit} className="mb-4 flex flex-wrap items-end gap-3">
                <ManagementField id="date" label={copy.date}>
                    <input id="date" required type="date" max={today} className={fieldControl} value={form.data.date}
                        onChange={(event) => form.setData('date', event.currentTarget.value)} />
                </ManagementField>
                <button type="submit" className={primaryButton} disabled={form.processing}>{copy.showDay}</button>
            </form>
            <dl className="mb-4 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 p-3">
                {Object.entries(totals).map(([key, value]) => <div key={key}>
                    <dt className="text-sm text-slate-700">{copy[key as keyof Props['totals']]}</dt>
                    <dd className="wrap-anywhere font-semibold"><bdi>{taka(value, locale)}</bdi></dd>
                </div>)}
            </dl>
            {entries.data.length === 0 ? <p>{copy.noEntries}</p> : (
                // A cancelled expense keeps its number, so the type is part of the key.
                <DataTable caption={copy.cashEntry} columns={columns} rows={entries.data} rowKey={(entry) => entry.type + entry.number} />
            )}
            <Pagination page={entries} locale={locale} />
        </SalesInvoiceLayout>
    );
}
