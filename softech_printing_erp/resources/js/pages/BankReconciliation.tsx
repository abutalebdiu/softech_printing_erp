import { Link, usePage } from '@inertiajs/react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import { bankReconciliationCopy, type BankTransfer } from '../layouts/bankReconciliation';
import { expenseDate } from '../layouts/expenses';
import { jobDate, taka, type JobShop } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import SalesInvoiceLayout from '../layouts/SalesInvoiceLayout';

type Props = { shop: JobShop; matched: boolean; pendingUrl: string; matchedUrl: string; records: Page<BankTransfer> };

export default function BankReconciliation({ shop, matched, pendingUrl, matchedUrl, records }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = bankReconciliationCopy[locale];
    const filterLink = textLink + ' aria-[current=page]:underline aria-[current=page]:underline-offset-4';

    return (
        <SalesInvoiceLayout shop={shop} title={copy.title}>
            <nav className="flex flex-wrap gap-x-4" aria-label={copy.title}>
                <Link href={pendingUrl} className={filterLink} aria-current={matched ? undefined : 'page'}>{copy.pending}</Link>
                <Link href={matchedUrl} className={filterLink} aria-current={matched ? 'page' : undefined}>{copy.matched}</Link>
            </nav>
            {records.data.length === 0 ? <p>{matched ? copy.noMatched : copy.noPending}</p> : (
                <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 px-3">
                    {records.data.map((row) => (
                        <li key={row.number} className="flex flex-wrap justify-between gap-x-5 gap-y-2 py-3">
                            <div className="min-w-0">
                                <p className="font-semibold">{row.number} · {copy[row.direction]}</p>
                                <p className="wrap-anywhere text-sm text-slate-700"><bdi>{row.reference}</bdi> · {jobDate(row.paidAt, locale)}</p>
                                {row.statementDate && <p className="text-sm text-slate-700">{copy.statementDate} · {expenseDate(row.statementDate, locale)}</p>}
                            </div>
                            <div className="flex flex-col items-start gap-1">
                                <bdi className="font-semibold">{taka(row.amount, locale)}</bdi>
                                <Link href={row.reviewUrl} className={textLink}>{matched ? copy.details : copy.review}</Link>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            <Pagination page={records} locale={locale} />
        </SalesInvoiceLayout>
    );
}
