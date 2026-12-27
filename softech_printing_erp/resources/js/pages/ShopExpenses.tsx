import { Link, usePage } from '@inertiajs/react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import DataTable, { ListTools, type Column, type SortChoice } from '../layouts/DataTable';
import { expenseCopy, expenseDate } from '../layouts/expenses';
import { taka, type JobShop } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import SalesInvoiceLayout, { paymentMethods, type PaymentMethod } from '../layouts/SalesInvoiceLayout';
import { shopName, type Names } from '../layouts/ShopManagementLayout';
import { tableCopy, type ListQuery } from '../layouts/table';
import { EmptyState, StatusBadge } from '../layouts/ui';

type Row = { number: string; category: Names; description: string; date: string; method: PaymentMethod; amount: string; reversalReason: string | null; reverseUrl: string | null };
type Props = { shop: JobShop; records: Page<Row>; query: ListQuery; createUrl: string; cashbookUrl: string };

const listCopy = {
    bn: {
        search: 'খরচ খুঁজুন', hint: 'খরচের বিবরণ বা ধরন', number: 'খরচ নম্বর', category: 'ধরন', description: 'বিবরণ', date: 'তারিখ', method: 'মাধ্যম', amount: 'পরিমাণ',
        newest: 'নতুন খরচ আগে', oldest: 'পুরোনো খরচ আগে', biggest: 'বেশি টাকার খরচ আগে', smallest: 'কম টাকার খরচ আগে',
        action: 'করণীয়', cancel: 'বাতিল করুন', cancelled: 'বাতিল', reason: 'বাতিলের কারণ',
    },
    en: {
        search: 'Find an expense', hint: 'Description or category', number: 'Expense number', category: 'Category', description: 'Description', date: 'Date', method: 'Method', amount: 'Amount',
        newest: 'Newest first', oldest: 'Oldest first', biggest: 'Largest amount first', smallest: 'Smallest amount first',
        action: 'Action', cancel: 'Cancel', cancelled: 'Cancelled', reason: 'Reason',
    },
};

export default function ShopExpenses({ shop, records, query, createUrl, cashbookUrl }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = expenseCopy[locale];
    const words = listCopy[locale];

    const columns: Column<Row>[] = [
        { id: 'number', header: words.number, cell: (row) => <bdi className="whitespace-nowrap font-semibold">{row.number}</bdi> },
        { id: 'category', header: words.category, cell: (row) => shopName(row.category, locale) },
        {
            id: 'description', header: words.description,
            cell: (row) => row.reversalReason === null ? row.description : <>{row.description}<span className="block text-sm text-slate-700">{words.reason}: {row.reversalReason}</span></>,
        },
        {
            id: 'date', header: words.date, sortKey: 'date', startsIn: 'desc',
            cell: (row) => <time className="whitespace-nowrap" dateTime={row.date}>{expenseDate(row.date, locale)}</time>,
        },
        { id: 'method', header: words.method, cell: (row) => paymentMethods[locale][row.method] },
        {
            id: 'amount', header: words.amount, sortKey: 'amount', startsIn: 'desc', end: true,
            cell: (row) => <bdi className={'whitespace-nowrap font-semibold' + (row.reverseUrl === null ? ' text-slate-600 line-through' : '')}>{taka(row.amount, locale)}</bdi>,
        },
        {
            id: 'action', header: words.action, end: true,
            cell: (row) => row.reverseUrl === null ? <StatusBadge tone="muted" className="whitespace-nowrap">{words.cancelled}</StatusBadge>
                : <Link href={row.reverseUrl} className={textLink + ' whitespace-nowrap'} aria-label={`${words.cancel} ${row.number}`}>{words.cancel}</Link>,
        },
    ];
    const choices: SortChoice[] = [
        { sort: 'date', dir: 'desc', label: words.newest }, { sort: 'date', dir: 'asc', label: words.oldest },
        { sort: 'amount', dir: 'desc', label: words.biggest }, { sort: 'amount', dir: 'asc', label: words.smallest },
    ];

    return (
        <SalesInvoiceLayout shop={shop} title={copy.title}>
            <nav className="flex flex-wrap gap-x-4" aria-label={copy.title}>
                <Link href={createUrl} className={textLink}>{copy.add}</Link>
                <Link href={cashbookUrl} className={textLink}>{copy.cashbook}</Link>
            </nav>
            <ListTools label={words.search} hint={words.hint} query={query} total={records.total ?? records.data.length} choices={choices} />
            {records.data.length === 0
                ? <EmptyState message={query.q !== '' ? tableCopy[locale].noMatch : copy.empty} />
                : <DataTable caption={copy.title} columns={columns} rows={records.data} rowKey={(row) => row.number} query={query} />}
            <Pagination page={records} locale={locale} />
        </SalesInvoiceLayout>
    );
}
