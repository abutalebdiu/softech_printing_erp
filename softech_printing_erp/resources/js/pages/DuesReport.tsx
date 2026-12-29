import { Link, usePage } from '@inertiajs/react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { expenseDate } from '../layouts/expenses';
import { taka, type JobShop } from '../layouts/jobs';
import Pagination from '../layouts/Pagination';
import SalesInvoiceLayout from '../layouts/SalesInvoiceLayout';
import { duesReportCopy } from '../layouts/salesReports';
import { dhakaDay } from '../layouts/table';
import { IconLabel } from '../layouts/ui';
import WhatsAppSend from '../layouts/WhatsAppSend';

type Row = {
    id: number | null; name: string | null; phone: string | null; url: string | null; due: string; oldest: string; whatsappUrl: string | null;
    invoices: { id: number; number: string; issuedAt: string; total: string; due: string; url: string }[]; moreBills: number;
};
type Props = { shop: JobShop; today: string; limit: number; total: string; invoices: number; customers: number; shown: number; page: number;
    rows: Row[]; prevUrl: string | null; nextUrl: string | null; allDueUrl: string; exportUrl: string | null; excelUrl: string | null };

export default function DuesReport({ shop, today, limit, total, invoices, customers, shown, page, rows, prevUrl, nextUrl, allDueUrl, exportUrl, excelUrl }: Props) {
    const { locale, shopMenu } = usePage<SharedProps>().props;
    const copy = duesReportCopy[locale];
    const count = (value: number) => new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(value);

    return (
        <SalesInvoiceLayout shop={shop} title={copy.title}>
            <div className="mt-3 grid gap-4">
                <p className="text-sm text-slate-700 print:hidden">{copy.scope}</p>
                <p className="text-sm font-semibold text-slate-800">{copy.asOf.replace(':date', expenseDate(today, locale))}</p>
            <dl className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-xl bg-slate-100 p-3">
                        <dt className="text-sm text-slate-700">{copy.total}</dt>
                        <dd className="wrap-anywhere text-lg font-semibold"><bdi>{taka(total, locale)}</bdi></dd>
                    </div>
                    <div className="rounded-xl border border-slate-200 p-3">
                        <dt className="text-sm text-slate-700">{copy.customers}</dt>
                        <dd className="text-lg font-semibold"><bdi>{count(customers)}</bdi></dd>
                    </div>
                    <div className="rounded-xl border border-slate-200 p-3">
                        <dt className="text-sm text-slate-700">{copy.invoices}</dt>
                        <dd className="text-lg font-semibold"><bdi>{count(invoices)}</bdi></dd>
                    </div>
                </dl>
                {rows.length === 0 ? <p className="text-slate-700">{copy.empty}</p> : (
                    <ul className="grid gap-3">
                        {rows.map((row) => (
                            <li key={row.id ?? 'walk-in'} className="break-inside-avoid rounded-xl border border-slate-200 px-3">
                                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-3">
                                    <h2 className="wrap-anywhere font-semibold">
                                        {row.name === null ? copy.walkIn : row.url ? <Link href={row.url} className={textLink}>{row.name}</Link> : row.name}
                                    </h2>
                                    <p className="wrap-anywhere text-lg font-semibold"><bdi>{taka(row.due, locale)}</bdi></p>
                                </div>
                                <p className="-mt-2 pb-2 text-sm text-slate-700">
                                    {row.phone && <><a href={`tel:${row.phone}`} className={textLink}><IconLabel icon="phone"><bdi>{row.phone}</bdi></IconLabel></a> · </>}
                                    {copy.since} <time dateTime={row.oldest}>{expenseDate(row.oldest, locale)}</time>
                                </p>
                                {row.whatsappUrl && <p className="-mt-1 pb-1"><WhatsAppSend url={row.whatsappUrl} locale={locale} /></p>}
                                <ul className="divide-y divide-slate-200 border-t border-slate-200">
                                    {row.invoices.map((bill) => (
                                        <li key={bill.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2">
                                            <p>
                                                <Link href={bill.url} className={textLink}><bdi>{bill.number}</bdi></Link>
                                                <span className="text-sm text-slate-700"> · <time dateTime={dhakaDay(bill.issuedAt)}>{expenseDate(dhakaDay(bill.issuedAt), locale)}</time></span>
                                            </p>
                                            <p className="wrap-anywhere text-sm text-slate-700">{copy.billTotal} <bdi>{taka(bill.total, locale)}</bdi> · <span className="font-semibold text-slate-900">{copy.due} <bdi>{taka(bill.due, locale)}</bdi></span></p>
                                        </li>
                                    ))}
                                </ul>
                                {row.moreBills > 0 && <p className="border-t border-slate-200 py-2 text-sm">
                                    <Link href={allDueUrl} className={textLink}><IconLabel icon="receipt">{copy.moreBills.replace(':count', count(row.moreBills))}</IconLabel></Link>
                                </p>}
                            </li>
                        ))}
                    </ul>
                )}
                {shown < customers && <p className="text-sm text-slate-700">
                    {copy.limit.replace(':all', count(customers)).replace(':from', count((page - 1) * limit + 1)).replace(':to', count((page - 1) * limit + shown))}
                </p>}
                <div className="print:hidden"><Pagination page={{ data: rows, prev_page_url: prevUrl, next_page_url: nextUrl }} locale={locale} /></div>
                <div className="flex flex-wrap gap-4 print:hidden">
                    <button type="button" onClick={() => window.print()} className={primaryButton}><IconLabel icon="printer">{copy.print}</IconLabel></button>
                    {exportUrl && <a href={exportUrl} className={textLink} download><IconLabel icon="download">{copy.exportCsv}</IconLabel></a>}
                    {excelUrl && <a href={excelUrl} className={textLink} download><IconLabel icon="download">{copy.exportExcel}</IconLabel></a>}
                    {shopMenu?.urls.salesReport && <Link href={shopMenu.urls.salesReport} className={textLink}><IconLabel icon="chart">{copy.sales}</IconLabel></Link>}
                </div>
            </div>
        </SalesInvoiceLayout>
    );
}
