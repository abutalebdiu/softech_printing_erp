import { Link, usePage } from '@inertiajs/react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import DataTable, { ListTools, type Column, type SortChoice } from '../layouts/DataTable';
import { jobDate, taka, type JobShop } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import { jobSummary, PrintCostLayout, printCostCopy, type Nav, type SavedQuote } from '../layouts/printCost';
import { tableCopy, type ListQuery } from '../layouts/table';
import { EmptyState } from '../layouts/ui';

type Props = { shop: JobShop; quotes: Page<SavedQuote>; query: ListQuery; nav: Nav };

const listCopy = {
    bn: {
        search: 'কোটেশন খুঁজুন', hint: 'কোটেশন নম্বর বা নোট', number: 'কোটেশন নম্বর', date: 'তারিখ', job: 'কাজের বিবরণ', total: 'মোট', action: 'করণীয়',
        newest: 'নতুন কোটেশন আগে', oldest: 'পুরোনো কোটেশন আগে', biggest: 'বেশি টাকার কোটেশন আগে', smallest: 'কম টাকার কোটেশন আগে',
    },
    en: {
        search: 'Find a quote', hint: 'Quote number or note', number: 'Quote number', date: 'Date', job: 'Job', total: 'Total', action: 'Action',
        newest: 'Newest first', oldest: 'Oldest first', biggest: 'Largest total first', smallest: 'Smallest total first',
    },
};

export default function PrintQuotes({ shop, quotes, query, nav }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = printCostCopy[locale];
    const words = listCopy[locale];

    const columns: Column<SavedQuote>[] = [
        { id: 'number', header: words.number, cell: (quote) => <bdi className="whitespace-nowrap font-semibold">{quote.number}</bdi> },
        {
            id: 'date', header: words.date, sortKey: 'date', startsIn: 'desc',
            cell: (quote) => <>
                <span className="block">{jobDate(quote.created, locale)}</span>
                {quote.author && <span className="block text-sm text-slate-700">{copy.by}: {quote.author}</span>}
            </>,
        },
        {
            id: 'job', header: words.job,
            cell: (quote) => <>
                {quote.note && <span className="block font-medium">{quote.note}</span>}
                <span className="block text-sm text-slate-700">{jobSummary(quote.snapshot.input, locale)}</span>
            </>,
        },
        {
            id: 'total', header: words.total, sortKey: 'total', startsIn: 'desc', end: true,
            cell: (quote) => <bdi className="whitespace-nowrap font-semibold tabular-nums">{taka(quote.total, locale)}</bdi>,
        },
        {
            id: 'action', header: words.action, end: true,
            cell: (quote) => (
                <span className="inline-flex flex-wrap justify-end gap-x-4">
                    <Link href={quote.url} className={textLink} aria-label={`${copy.open} ${quote.number}`}>{copy.open}</Link>
                    {quote.jobUrl && <Link href={quote.jobUrl} className={textLink} aria-label={`${copy.useForJob} ${quote.number}`}>{copy.useForJob}</Link>}
                </span>
            ),
        },
    ];
    const choices: SortChoice[] = [
        { sort: 'date', dir: 'desc', label: words.newest }, { sort: 'date', dir: 'asc', label: words.oldest },
        { sort: 'total', dir: 'desc', label: words.biggest }, { sort: 'total', dir: 'asc', label: words.smallest },
    ];

    return (
        <PrintCostLayout shop={shop} title={copy.quotes} nav={nav} current="quotes">
            <ListTools label={words.search} hint={words.hint} query={query} total={quotes.total ?? quotes.data.length} choices={choices} />
            {quotes.data.length === 0
                ? <EmptyState message={query.q !== '' ? tableCopy[locale].noMatch : copy.emptyQuotes} />
                : <DataTable caption={copy.quotes} columns={columns} rows={quotes.data} rowKey={(quote) => quote.id} query={query} />}
            <Pagination page={quotes} locale={locale} />
        </PrintCostLayout>
    );
}
