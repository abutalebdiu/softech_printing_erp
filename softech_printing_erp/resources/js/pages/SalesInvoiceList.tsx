import { Link, usePage } from '@inertiajs/react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import { jobCopy, jobDate, taka, type JobShop } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import SalesInvoiceLayout, { salesCopy } from '../layouts/SalesInvoiceLayout';

type Row = { id: number; number: string; customer: string | null; total: string | null; due: string | null; issuedAt: string | null; url: string };
type Props = { shop: JobShop; records: Page<Row>; isJobs: boolean; onlyDue: boolean; indexUrl: string; jobsUrl: string; dueUrl: string; counterUrl: string };

export default function SalesInvoiceList({ shop, records, isJobs, onlyDue, indexUrl, jobsUrl, dueUrl, counterUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = salesCopy[locale];
    const tab = textLink + ' aria-[current=page]:underline aria-[current=page]:underline-offset-4';

    return (
        <SalesInvoiceLayout shop={shop} title={isJobs ? copy.jobs : onlyDue ? copy.dueInvoices : copy.invoices} error={errors.invoice}>
            <nav aria-label={copy.invoices} className="flex flex-wrap gap-x-4">
                <Link href={indexUrl} className={tab} aria-current={isJobs || onlyDue ? undefined : 'page'}>{copy.invoices}</Link>
                <Link href={dueUrl} className={tab} aria-current={onlyDue ? 'page' : undefined}>{copy.dueInvoices}</Link>
                <Link href={jobsUrl} className={tab} aria-current={isJobs ? 'page' : undefined}>{copy.jobs}</Link>
                <Link href={counterUrl} className={textLink}>{copy.newCounterSale}</Link>
            </nav>
            {records.data.length === 0 ? <p className="my-3 text-slate-700">{isJobs ? copy.emptyJobs : onlyDue ? copy.emptyDue : copy.emptyInvoices}</p> : (
                <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 px-3">
                    {records.data.map((row) => (
                        <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-4 py-2">
                            <div className="min-w-0">
                                <p className="break-words font-semibold">{row.number}</p>
                                <p className="break-words text-sm text-slate-700">{row.customer ?? jobCopy[locale].walkIn}</p>
                                {row.issuedAt && <time className="text-sm text-slate-700" dateTime={row.issuedAt}>{jobDate(row.issuedAt, locale)}</time>}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4">
                                {row.total !== null && <div className="text-sm"><bdi className="font-semibold">{taka(row.total, locale)}</bdi>
                                    {row.due !== null && <span className="block">{copy.due} <bdi>{taka(row.due, locale)}</bdi></span>}
                                </div>}
                                <Link href={row.url} className={textLink} aria-label={`${isJobs ? copy.preview : copy.open} ${row.number}`}>
                                    {isJobs ? copy.preview : copy.open}
                                </Link>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            <Pagination page={records} locale={locale} />
        </SalesInvoiceLayout>
    );
}
