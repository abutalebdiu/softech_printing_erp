import { Link, usePage } from '@inertiajs/react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import { bankReconciliationCopy, type BankTransfer } from '../layouts/bankReconciliation';
import DataTable, { ListTools, type Column, type SortChoice } from '../layouts/DataTable';
import { expenseDate } from '../layouts/expenses';
import { jobDate, taka, type JobShop } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import SalesInvoiceLayout from '../layouts/SalesInvoiceLayout';
import { tableCopy, type ListQuery } from '../layouts/table';

type Props = { shop: JobShop; matched: boolean; pendingUrl: string; matchedUrl: string; records: Page<BankTransfer>; query: ListQuery };

const listCopy = {
    bn: {
        search: 'লেনদেন খুঁজুন', hint: 'রেফারেন্স বা বিল নম্বর', number: 'নম্বর', reference: 'রেফারেন্স', paid: 'লেনদেনের সময়', amount: 'পরিমাণ', action: 'করণীয়',
        matchedFirst: 'সদ্য মেলানো আগে', newest: 'নতুন লেনদেন আগে', oldest: 'পুরোনো লেনদেন আগে', biggest: 'বেশি টাকা আগে', smallest: 'কম টাকা আগে',
    },
    en: {
        search: 'Find a transfer', hint: 'Reference or invoice number', number: 'Number', reference: 'Reference', paid: 'Paid at', amount: 'Amount', action: 'Action',
        matchedFirst: 'Matched most recently', newest: 'Newest first', oldest: 'Oldest first', biggest: 'Largest amount first', smallest: 'Smallest amount first',
    },
};

export default function BankReconciliation({ shop, matched, pendingUrl, matchedUrl, records, query }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = bankReconciliationCopy[locale];
    const words = listCopy[locale];
    const filterLink = textLink + ' aria-[current=page]:underline aria-[current=page]:underline-offset-4';

    const columns: Column<BankTransfer>[] = [
        {
            id: 'number', header: words.number,
            cell: (row) => <><bdi className="whitespace-nowrap font-semibold">{row.number}</bdi><span className="block text-sm text-slate-700">{copy[row.direction]}</span></>,
        },
        { id: 'reference', header: words.reference, cell: (row) => <bdi className="wrap-anywhere">{row.reference}</bdi> },
        { id: 'date', header: words.paid, sortKey: 'date', startsIn: 'desc', cell: (row) => jobDate(row.paidAt, locale) },
        ...(matched ? [{ id: 'statement', header: copy.statementDate, cell: (row: BankTransfer) => row.statementDate && expenseDate(row.statementDate, locale) }] : []),
        { id: 'amount', header: words.amount, sortKey: 'amount', startsIn: 'desc', end: true, cell: (row) => <bdi className="whitespace-nowrap font-semibold">{taka(row.amount, locale)}</bdi> },
        {
            id: 'action', header: words.action, end: true,
            cell: (row) => <Link href={row.reviewUrl} className={textLink} aria-label={`${matched ? copy.details : copy.review} ${row.number}`}>{matched ? copy.details : copy.review}</Link>,
        },
    ];
    const choices: SortChoice[] = [
        ...(matched ? [{ sort: 'matched', dir: 'desc' as const, label: words.matchedFirst }] : []),
        { sort: 'date', dir: 'desc', label: words.newest }, { sort: 'date', dir: 'asc', label: words.oldest },
        { sort: 'amount', dir: 'desc', label: words.biggest }, { sort: 'amount', dir: 'asc', label: words.smallest },
    ];

    return (
        <SalesInvoiceLayout shop={shop} title={copy.title}>
            <nav className="flex flex-wrap gap-x-4" aria-label={copy.title}>
                <Link href={pendingUrl} className={filterLink} aria-current={matched ? undefined : 'page'}>{copy.pending}</Link>
                <Link href={matchedUrl} className={filterLink} aria-current={matched ? 'page' : undefined}>{copy.matched}</Link>
            </nav>
            <ListTools label={words.search} hint={words.hint} query={query} total={records.total ?? records.data.length} choices={choices} />
            {records.data.length === 0
                ? <p>{query.q !== '' ? tableCopy[locale].noMatch : matched ? copy.noMatched : copy.noPending}</p>
                : <DataTable caption={copy.title} columns={columns} rows={records.data} rowKey={(row) => row.number} query={query} />}
            <Pagination page={records} locale={locale} />
        </SalesInvoiceLayout>
    );
}
