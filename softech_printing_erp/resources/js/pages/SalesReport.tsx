import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { expenseDate } from '../layouts/expenses';
import { taka, type JobShop } from '../layouts/jobs';
import SalesInvoiceLayout, { paymentMethods, type PaymentMethod } from '../layouts/SalesInvoiceLayout';
import { salesReportCopy } from '../layouts/salesReports';
import { fieldControl, fieldError, focusError, ManagementField, shopName } from '../layouts/ShopManagementLayout';
import { IconLabel } from '../layouts/ui';

type Props = {
    shop: JobShop; from: string; to: string; today: string; reportUrl: string; maxDays: number; excelUrl: string | null;
    totals: { invoices: number; sales: string; voided: string; voidedBills: number; received: string; refunded: string; net: string; stillDue: string };
    methods: { method: PaymentMethod; received: string; refunded: string; net: string }[];
    days: { date: string; invoices: number; sales: string; voided: string; net: string }[];
    services: { name_bn: string; name_en: string | null; quantity: string; sales: string }[];
};

export default function SalesReport({ shop, from, to, today, reportUrl, totals, methods, days, services, excelUrl }: Props) {
    const { locale, errors, shopMenu } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = salesReportCopy[locale];
    const form = useForm({ from, to });
    const monthStart = today.slice(0, 8) + '01';
    const range = (start: string) => `${reportUrl}?from=${start}&to=${today}`;
    const quantity = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { maximumFractionDigits: 3 });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!form.processing) form.get(reportUrl, { preserveState: 'errors', onError: focusError });
    }

    return (
        <SalesInvoiceLayout shop={shop} title={copy.title}>
            <div className="mt-3 grid gap-4">
                <p className="text-sm text-slate-700 print:hidden">{copy.scope}</p>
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
                <p className="flex flex-wrap gap-x-4 gap-y-1 print:hidden">
                    <Link href={range(today)} className={textLink}><IconLabel icon="calendar">{copy.today}</IconLabel></Link>
                    <Link href={range(monthStart)} className={textLink}><IconLabel icon="calendar">{copy.thisMonth}</IconLabel></Link>
                </p>
                <p className="text-sm font-semibold text-slate-800">
                    <time dateTime={from}>{expenseDate(from, locale)}</time>
                    {from !== to && <> – <time dateTime={to}>{expenseDate(to, locale)}</time></>}
                </p>
                <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl border border-slate-200 p-3">
                        <dt className="text-sm text-slate-700">{copy.invoices}</dt>
                        <dd className="text-lg font-semibold"><bdi>{new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(totals.invoices)}</bdi></dd>
                    </div>
                    <div className="rounded-xl border border-slate-200 p-3">
                        <dt className="text-sm text-slate-700">{copy.sales}</dt>
                        <dd className="wrap-anywhere text-lg font-semibold"><bdi>{taka(totals.sales, locale)}</bdi></dd>
                        {totals.voidedBills > 0 && <dd className="mt-1 text-sm text-slate-700">
                            {copy.voidedNote.replace(':count', new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(totals.voidedBills))} <bdi>{taka(totals.voided, locale)}</bdi>
                        </dd>}
                    </div>
                    <div className="rounded-xl bg-slate-100 p-3">
                        <dt className="text-sm text-slate-700">{copy.net}</dt>
                        <dd className="wrap-anywhere text-lg font-semibold"><bdi>{taka(totals.net, locale)}</bdi></dd>
                        <dd className="mt-1 text-sm text-slate-700">{copy.received} <bdi>{taka(totals.received, locale)}</bdi> · {copy.refunded} <bdi>{taka(totals.refunded, locale)}</bdi></dd>
                    </div>
                    <div className="rounded-xl border border-slate-200 p-3">
                        <dt className="text-sm text-slate-700">{copy.stillDue}</dt>
                        <dd className="wrap-anywhere text-lg font-semibold"><bdi>{taka(totals.stillDue, locale)}</bdi></dd>
                    </div>
                </dl>
                {methods.length === 0 && days.length === 0 ? <p className="text-slate-700">{copy.noActivity}</p> : (
                    <div className="grid gap-3 lg:grid-cols-2">
                        <section className="rounded-xl border border-slate-200 px-3">
                            <h2 className="py-3 font-semibold">{copy.byMethod}</h2>
                            <ul className="divide-y divide-slate-200 border-t border-slate-200">
                                {methods.map((row) => (
                                    <li key={row.method} className="py-2">
                                        <p className="flex flex-wrap justify-between gap-x-3"><span className="font-medium">{paymentMethods[locale][row.method]}</span><span className="wrap-anywhere font-semibold"><bdi>{taka(row.net, locale)}</bdi></span></p>
                                        <p className="text-sm text-slate-700">{copy.received} <bdi>{taka(row.received, locale)}</bdi> · {copy.refunded} <bdi>{taka(row.refunded, locale)}</bdi></p>
                                    </li>
                                ))}
                            </ul>
                        </section>
                        <section className="rounded-xl border border-slate-200 px-3">
                            <h2 className="py-3 font-semibold">{copy.byDay}</h2>
                            <ul className="divide-y divide-slate-200 border-t border-slate-200">
                                {days.map((row) => (
                                    <li key={row.date} className="py-2">
                                        <p className="flex flex-wrap justify-between gap-x-3"><time dateTime={row.date} className="font-medium">{expenseDate(row.date, locale)}</time><span className="wrap-anywhere font-semibold"><bdi>{taka(row.net, locale)}</bdi></span></p>
                                        <p className="text-sm text-slate-700">
                                            {copy.billCount.replace(':count', new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(row.invoices))} · {copy.salesOf} <bdi>{taka(row.sales, locale)}</bdi>
                                            {row.voided !== '0.00' && <> · {copy.voidedDay} <bdi>{taka(row.voided, locale)}</bdi></>}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    </div>
                )}
                {services.length > 0 && (
                    <section className="rounded-xl border border-slate-200 px-3">
                        <h2 className="py-3 font-semibold">{copy.byService}</h2>
                        <ul className="divide-y divide-slate-200 border-t border-slate-200">
                            {services.map((row) => (
                                <li key={row.name_bn + row.quantity + row.sales} className="flex break-inside-avoid flex-wrap items-baseline justify-between gap-x-3 py-2">
                                    <p className="wrap-anywhere">
                                        <span className="font-medium">{shopName(row, locale)}</span>
                                        <span className="text-sm text-slate-700"> · {copy.quantityOf.replace(':quantity', quantity.format(Number(row.quantity)))}</span>
                                    </p>
                                    <p className="wrap-anywhere font-semibold"><bdi>{taka(row.sales, locale)}</bdi></p>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
                <div className="flex flex-wrap gap-4 print:hidden">
                    <button type="button" onClick={() => window.print()} className={primaryButton}><IconLabel icon="printer">{copy.print}</IconLabel></button>
                    {excelUrl && <a href={excelUrl} className={textLink} download><IconLabel icon="download">{copy.excel}</IconLabel></a>}
                    {shopMenu?.urls.duesReport && <Link href={shopMenu.urls.duesReport} className={textLink}><IconLabel icon="wallet">{copy.dues}</IconLabel></Link>}
                </div>
            </div>
        </SalesInvoiceLayout>
    );
}
