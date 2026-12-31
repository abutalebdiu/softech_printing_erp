import { router, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import type { SharedProps } from '../layouts/AccountLayout';
import DataTable, { type Column } from '../layouts/DataTable';
import { expenseDate } from '../layouts/expenses';
import { jobButton, taka, type JobShop } from '../layouts/jobs';
import { LinkButton } from '../layouts/page';
import SalesInvoiceLayout, { paymentMethods, type PaymentMethod } from '../layouts/SalesInvoiceLayout';
import { fieldControl, shopName } from '../layouts/ShopManagementLayout';
import { IconLabel, StatCard } from '../layouts/ui';

type Figures = { bills: number; sales: string; received: string; due: string; expenses: string; owed: string };
type Branch = Figures & { name_bn: string; name_en: string | null };
type Props = {
    shop: JobShop; date: string; today: string; pageUrl: string; duesUrl: string;
    totals: Figures; methods: { method: PaymentMethod; amount: string }[]; branches: Branch[];
};

const words = {
    bn: {
        title: 'দিনশেষের হিসাব', date: 'তারিখ', showDay: 'দিন দেখুন', sales: 'বিক্রি', received: 'টাকা হাতে পেয়েছেন', due: 'দিনের বিলে বাকি', expenses: 'খরচ',
        owed: 'গ্রাহকদের কাছে মোট বাকি', owedHint: 'আজ পর্যন্ত সব বিল মিলিয়ে', bills: ':count টি বিল', methods: 'টাকা কীভাবে এলো', nothing: 'এই দিনে কোনো টাকা আসেনি।',
        branches: 'শাখা অনুযায়ী', branch: 'শাখা', seeDues: 'বাকির তালিকা দেখুন',
    },
    en: {
        title: 'Account of the day', date: 'Date', showDay: 'Show day', sales: 'Sales', received: 'Money received', due: 'Still owed on the day’s bills', expenses: 'Expenses',
        owed: 'Owed by customers in all', owedHint: 'On all bills up to now', bills: ':count bills', methods: 'How the money came', nothing: 'No money came in on this day.',
        branches: 'By branch', branch: 'Branch', seeDues: 'Open the dues list',
    },
};

export default function DaySummary({ shop, date, today, pageUrl, duesUrl, totals, methods, branches }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = words[locale];
    const [day, setDay] = useState(date);
    const money = (value: string) => <bdi className="whitespace-nowrap">{taka(value, locale)}</bdi>;

    function show(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get(pageUrl, { date: day });
    }

    const columns: Column<Branch>[] = [
        { id: 'branch', header: copy.branch, cell: (row) => <span className="font-semibold">{shopName(row, locale)}</span> },
        { id: 'sales', header: copy.sales, end: true, cell: (row) => money(row.sales) },
        { id: 'received', header: copy.received, end: true, cell: (row) => money(row.received) },
        { id: 'due', header: copy.due, end: true, cell: (row) => money(row.due) },
        { id: 'expenses', header: copy.expenses, end: true, cell: (row) => money(row.expenses) },
        { id: 'owed', header: copy.owed, end: true, cell: (row) => money(row.owed) },
    ];

    return (
        <SalesInvoiceLayout shop={shop} title={copy.title} plain error={errors.date}>
            <form onSubmit={show} className="my-3 flex flex-wrap items-end gap-2 print:hidden">
                <div>
                    <label htmlFor="day" className="block font-medium">{copy.date}</label>
                    <input id="day" type="date" required max={today} className={fieldControl} value={day} onChange={(event) => setDay(event.currentTarget.value)} />
                </div>
                <button type="submit" className={jobButton}><IconLabel icon="calendar">{copy.showDay}</IconLabel></button>
            </form>
            <h2 className="mb-2 text-lg font-semibold">{expenseDate(date, locale)}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <StatCard strong label={copy.sales + ' · ' + copy.bills.replace(':count', new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(totals.bills))} value={money(totals.sales)} />
                <StatCard label={copy.received} value={money(totals.received)} />
                <StatCard label={copy.due} value={money(totals.due)} />
                <StatCard label={copy.expenses} value={money(totals.expenses)} />
                <StatCard label={copy.owed + ' (' + copy.owedHint + ')'} value={money(totals.owed)} />
            </div>
            <div className="mt-3"><LinkButton href={duesUrl} icon="clock">{copy.seeDues}</LinkButton></div>
            <section className="mt-4 rounded-card border border-line bg-white p-4">
                <h2 className="mb-2 font-semibold">{copy.methods}</h2>
                {methods.length === 0 ? <p className="text-muted">{copy.nothing}</p> : (
                    <dl className="max-w-md">
                        {methods.map((row) => (
                            <div key={row.method} className="flex justify-between gap-3 border-b border-slate-200 py-1 last:border-0">
                                <dt>{paymentMethods[locale][row.method]}</dt>
                                <dd className="font-semibold">{money(row.amount)}</dd>
                            </div>
                        ))}
                    </dl>
                )}
            </section>
            {branches.length > 1 && (
                <section className="mt-4">
                    <h2 className="mb-2 text-lg font-semibold">{copy.branches}</h2>
                    <DataTable caption={copy.branches} columns={columns} rows={branches} rowKey={(row) => row.name_bn} />
                </section>
            )}
        </SalesInvoiceLayout>
    );
}
