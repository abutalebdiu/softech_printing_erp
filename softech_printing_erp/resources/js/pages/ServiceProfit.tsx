import { useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import { catalogCopy, type Unit } from '../layouts/CatalogLayout';
import DataTable, { type Column } from '../layouts/DataTable';
import { expenseDate } from '../layouts/expenses';
import { taka, type JobShop } from '../layouts/jobs';
import { LinkButton } from '../layouts/page';
import SalesInvoiceLayout from '../layouts/SalesInvoiceLayout';
import { fieldControl, fieldError, focusError, ManagementField, shopName, type Names } from '../layouts/ShopManagementLayout';
import { IconLabel, Notice, StatCard } from '../layouts/ui';

type Row = Names & { quantity: string; sales: string; cost: string | null; profit: string | null };
type Service = Names & { id: number; unit: Unit; price: string; cost: string | null };
type Props = {
    shop: JobShop; from: string; to: string; today: string; reportUrl: string; incomeUrl: string; services: Service[] | null; costsUrl: string;
    rows: Row[]; totals: { sales: string; cost: string; profit: string; unknown: string };
};

const words = {
    bn: {
        title: 'সার্ভিস অনুযায়ী লাভ', from: 'শুরুর তারিখ', to: 'শেষ তারিখ', show: 'রিপোর্ট দেখুন', sales: 'বিক্রি', cost: 'বানানোর খরচ', profit: 'লাভ',
        service: 'সার্ভিস', quantity: 'পরিমাণ', noCost: 'খরচ দেওয়া নেই', empty: 'এই সময়ে কোনো বিক্রি নেই।',
        unknown: ':amount টাকার বিক্রির খরচ জানা নেই, তাই সেটা লাভের হিসাবে ধরা হয়নি। নিচে খরচ দিয়ে দিন।', unknownStaff: ':amount টাকার বিক্রির খরচ জানা নেই, তাই সেটা লাভের হিসাবে ধরা হয়নি।',
        scope: 'এখানে শুধু সার্ভিস বানানোর খরচ ধরা হয়। দোকান ভাড়া, বেতন, বিদ্যুৎ ধরা হয় না।', income: 'সব খরচ ধরে হিসাব দেখুন',
        costsTitle: 'প্রতি এককে আপনার খরচ', costsHelp: 'কাগজ, কালি বা বাইরে থেকে করানোর খরচ লিখুন। যেটা জানেন না সেটা খালি রাখুন। আগের বিলে খরচ জমা থাকলে সেটা বদলায় না।',
        price: 'দাম', costLabel: ':name, প্রতি :unit খরচ (৳)', save: 'খরচ সেভ করুন', saving: 'সেভ হচ্ছে…', none: 'কোনো চালু সার্ভিস নেই।',
    },
    en: {
        title: 'Profit by service', from: 'From', to: 'To', show: 'Show report', sales: 'Sales', cost: 'Cost to make', profit: 'Profit',
        service: 'Service', quantity: 'Quantity', noCost: 'No cost given', empty: 'Nothing was sold in this period.',
        unknown: 'The cost of sales worth :amount is not known, so they are left out of the profit. Give the costs below.', unknownStaff: 'The cost of sales worth :amount is not known, so they are left out of the profit.',
        scope: 'Only what it costs to make each service is counted here. Rent, pay and power are not.', income: 'See the figures with every expense',
        costsTitle: 'Your cost per unit', costsHelp: 'Write what paper, ink or an outside supplier costs you. Leave empty what you do not know. A cost already kept on an old bill does not change.',
        price: 'Price', costLabel: ':name, cost per :unit (BDT)', save: 'Save costs', saving: 'Saving…', none: 'There are no active services.',
    },
};

function Costs({ services, costsUrl, open }: { services: Service[]; costsUrl: string; open: boolean }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = words[locale];
    const form = useForm({ costs: Object.fromEntries(services.map((service) => [service.id, service.cost ?? ''])) as Record<string, string> });
    const errors = form.errors as Record<string, string | undefined>;

    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.put(costsUrl, { preserveScroll: true, onError: focusError });
    }

    return (
        <details open={open} className="rounded-card border border-line bg-white p-4 print:hidden">
            <summary className="flex min-h-11 cursor-pointer items-center text-lg font-semibold">{copy.costsTitle}</summary>
            <p className="my-2 text-sm text-slate-700">{copy.costsHelp}</p>
            {services.length === 0 ? <p className="text-muted">{copy.none}</p> : (
                <form onSubmit={save} className="form-columns space-y-3">
                    {services.map((service) => {
                        const id = 'costs.' + service.id;

                        return (
                            <ManagementField key={service.id} id={id} error={errors[id]}
                                label={copy.costLabel.replace(':name', shopName(service, locale)).replace(':unit', catalogCopy[locale].units[service.unit])}
                                hint={copy.price + ': ' + taka(service.price, locale)}>
                                <input id={id} inputMode="decimal" maxLength={19} className={fieldControl} value={form.data.costs[service.id]}
                                    {...fieldError(id, errors[id], id + '-hint')}
                                    onChange={(event) => form.setData('costs', { ...form.data.costs, [service.id]: event.currentTarget.value })} />
                            </ManagementField>
                        );
                    })}
                    <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon="check">{form.processing ? copy.saving : copy.save}</IconLabel></button>
                </form>
            )}
        </details>
    );
}

export default function ServiceProfit({ shop, from, to, today, reportUrl, incomeUrl, services, costsUrl, rows, totals }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = words[locale];
    const form = useForm({ from, to });
    const money = (value: string) => <bdi className="whitespace-nowrap">{taka(value, locale)}</bdi>;
    const missing = <span className="text-sm text-slate-700">{copy.noCost}</span>;

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!form.processing) form.get(reportUrl, { preserveState: 'errors', onError: focusError });
    }

    const columns: Column<Row>[] = [
        { id: 'service', header: copy.service, cell: (row) => <span className="font-semibold break-words">{shopName(row, locale)}</span> },
        { id: 'quantity', header: copy.quantity, end: true, cell: (row) => new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { maximumFractionDigits: 3 }).format(Number(row.quantity)) },
        { id: 'sales', header: copy.sales, end: true, cell: (row) => money(row.sales) },
        { id: 'cost', header: copy.cost, end: true, cell: (row) => row.cost === null ? missing : money(row.cost) },
        {
            id: 'profit', header: copy.profit, end: true,
            cell: (row) => row.profit === null ? missing : <span className={row.profit.startsWith('-') ? 'font-semibold text-red-700' : 'font-semibold'}>{money(row.profit)}</span>,
        },
    ];

    return (
        <SalesInvoiceLayout shop={shop} title={copy.title} plain>
            <div className="mt-3 grid gap-4">
                <form onSubmit={submit} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto] print:hidden">
                    <ManagementField id="from" label={copy.from} error={errors.from}>
                        <input id="from" type="date" required min="1000-01-01" max={today} className={fieldControl} value={form.data.from}
                            {...fieldError('from', errors.from)} onChange={(event) => form.setData('from', event.currentTarget.value)} />
                    </ManagementField>
                    <ManagementField id="to" label={copy.to} error={errors.to}>
                        <input id="to" type="date" required min="1000-01-01" max={today} className={fieldControl} value={form.data.to}
                            {...fieldError('to', errors.to)} onChange={(event) => form.setData('to', event.currentTarget.value)} />
                    </ManagementField>
                    <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon="search">{copy.show}</IconLabel></button>
                </form>
                <p className="text-sm text-slate-700">
                    <time dateTime={from}>{expenseDate(from, locale)}</time>
                    {from !== to && <> – <time dateTime={to}>{expenseDate(to, locale)}</time></>}
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                    <StatCard label={copy.sales} value={money(totals.sales)} />
                    <StatCard label={copy.cost} value={money(totals.cost)} />
                    <StatCard strong label={copy.profit} value={money(totals.profit)} />
                </div>
                {totals.unknown !== '0.00' && <Notice tone="neutral">{(services ? copy.unknown : copy.unknownStaff).replace(':amount', taka(totals.unknown, locale))}</Notice>}
                <p className="text-sm text-slate-700">{copy.scope}</p>
                <div className="print:hidden"><LinkButton href={incomeUrl} icon="chart">{copy.income}</LinkButton></div>
                {rows.length === 0 ? <p className="text-muted">{copy.empty}</p>
                    : <DataTable caption={copy.title} columns={columns} rows={rows} rowKey={(row) => row.name_bn + row.quantity + row.sales} />}
                {services !== null && <Costs key={costsUrl} services={services} costsUrl={costsUrl}
                    open={totals.unknown !== '0.00' || services.every((service) => service.cost === null) || Object.keys(errors).some((key) => key.startsWith('costs'))} />}
            </div>
        </SalesInvoiceLayout>
    );
}
