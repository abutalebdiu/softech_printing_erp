import { Link, usePage } from '@inertiajs/react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import DataTable, { ListTools, type Column, type SortChoice } from '../layouts/DataTable';
import { expenseDate } from '../layouts/expenses';
import { jobCopy, jobStatusTone, taka, type JobShop, type JobStatus } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import { FileLink, IconAction, LinkButton, RowActions, Tabs } from '../layouts/page';
import SalesInvoiceLayout, { salesCopy } from '../layouts/SalesInvoiceLayout';
import { dhakaDay, isFiltered, tableCopy, type ListQuery } from '../layouts/table';
import { EmptyState, StatusBadge } from '../layouts/ui';

type Row = { id: number; number: string; customer: string | null; status?: JobStatus; total: string | null; due: string | null; issuedAt: string | null; url: string; void?: boolean };
type Props = { shop: JobShop; records: Page<Row>; query: ListQuery; isJobs: boolean; onlyDue: boolean; indexUrl: string; jobsUrl: string | null; dueUrl: string; counterUrl: string | null; exportUrl: string | null; excelUrl: string | null };

const listCopy = {
    bn: {
        searchInvoice: 'বিল খুঁজুন', hintInvoice: 'বিল নম্বর বা গ্রাহকের নাম', searchJob: 'কাজ খুঁজুন', hintJob: 'কাজ নম্বর বা গ্রাহকের নাম',
        number: 'বিল নম্বর', jobNumber: 'কাজ নম্বর', customer: 'গ্রাহক', date: 'তারিখ', total: 'মোট', balance: 'বাকি', paid: 'পরিশোধ হয়েছে', action: 'করণীয়', state: 'কাজের অবস্থা',
        newest: 'নতুন বিল আগে', oldest: 'পুরোনো বিল আগে', biggest: 'বেশি টাকার বিল আগে', smallest: 'কম টাকার বিল আগে',
    },
    en: {
        searchInvoice: 'Find an invoice', hintInvoice: 'Invoice number or customer name', searchJob: 'Find a job', hintJob: 'Job number or customer name',
        number: 'Invoice number', jobNumber: 'Job number', customer: 'Customer', date: 'Date', total: 'Total', balance: 'Balance', paid: 'Paid', action: 'Action', state: 'Job status',
        newest: 'Newest first', oldest: 'Oldest first', biggest: 'Largest total first', smallest: 'Smallest total first',
    },
};

export default function SalesInvoiceList({ shop, records, query, isJobs, onlyDue, indexUrl, jobsUrl, dueUrl, counterUrl, exportUrl, excelUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = salesCopy[locale];
    const words = listCopy[locale];
    const customer = (row: Row) => row.customer ?? jobCopy[locale].walkIn;

    const invoiceColumns: Column<Row>[] = [
        { id: 'number', header: words.number, cell: (row) => <Link href={row.url} className={textLink + ' whitespace-nowrap'}><bdi>{row.number}</bdi></Link> },
        { id: 'customer', header: words.customer, cell: customer },
        {
            id: 'date', header: words.date, sortKey: 'issued', startsIn: 'desc',
            cell: (row) => row.issuedAt && <time className="whitespace-nowrap" dateTime={dhakaDay(row.issuedAt)}>{expenseDate(dhakaDay(row.issuedAt), locale)}</time>,
        },
        {
            id: 'total', header: words.total, sortKey: 'total', startsIn: 'desc', end: true,
            cell: (row) => row.total !== null && <bdi className={'whitespace-nowrap font-semibold' + (row.void ? ' text-slate-600 line-through' : '')}>{taka(row.total, locale)}</bdi>,
        },
        {
            id: 'balance', header: words.balance, end: true, cell: (row) => row.void ? <StatusBadge tone="muted" className="whitespace-nowrap">{copy.voided}</StatusBadge>
                : row.due === null ? null : row.due === '0.00'
                ? <StatusBadge tone="success" className="whitespace-nowrap">{words.paid}</StatusBadge>
                : <StatusBadge tone="danger" className="whitespace-nowrap">{copy.due} <bdi>{taka(row.due, locale)}</bdi></StatusBadge>,
        },
    ];
    const jobColumns: Column<Row>[] = [
        { id: 'number', header: words.jobNumber, cell: (row) => <bdi className="whitespace-nowrap font-semibold">{row.number}</bdi> },
        { id: 'customer', header: words.customer, cell: customer },
        {
            id: 'status', header: words.state,
            cell: (row) => row.status && <StatusBadge tone={jobStatusTone[row.status]} className="whitespace-nowrap">{jobCopy[locale].status[row.status]}</StatusBadge>,
        },
        { id: 'total', header: words.total, end: true, cell: (row) => row.total !== null && <bdi className="whitespace-nowrap font-semibold">{taka(row.total, locale)}</bdi> },
        {
            id: 'action', header: words.action, end: true,
            cell: (row) => <RowActions><IconAction icon="eye" label={`${copy.preview} ${row.number}`} href={row.url} /></RowActions>,
        },
    ];
    invoiceColumns.push({
        id: 'action', header: words.action, end: true,
        cell: (row) => <RowActions><IconAction icon="eye" label={`${copy.open} ${row.number}`} href={row.url} /></RowActions>,
    });
    const choices: SortChoice[] = isJobs ? [] : [
        { sort: 'issued', dir: 'desc', label: words.newest }, { sort: 'issued', dir: 'asc', label: words.oldest },
        { sort: 'total', dir: 'desc', label: words.biggest }, { sort: 'total', dir: 'asc', label: words.smallest },
    ];

    return (
        <SalesInvoiceLayout shop={shop} title={isJobs ? copy.jobs : onlyDue ? copy.dueInvoices : copy.invoices} error={errors.invoice} plain
            actions={counterUrl && <LinkButton href={counterUrl} icon="plus" variant="accent">{copy.newCounterSale}</LinkButton>}>
            <Tabs label={copy.invoices} tabs={[
                { href: indexUrl, label: copy.invoices, icon: 'receipt', current: !isJobs && !onlyDue },
                { href: dueUrl, label: copy.dueInvoices, icon: 'wallet', current: onlyDue },
                jobsUrl ? { href: jobsUrl, label: copy.jobs, icon: 'clipboard', current: isJobs } : null,
            ]} />
            <ListTools label={isJobs ? words.searchJob : words.searchInvoice} hint={isJobs ? words.hintJob : words.hintInvoice} query={query}
                total={records.total ?? records.data.length} choices={choices} dates={!isJobs} />
            {records.data.length === 0
                ? <EmptyState message={isFiltered(query) ? tableCopy[locale].noMatch : isJobs ? copy.emptyJobs : onlyDue ? copy.emptyDue : copy.emptyInvoices} />
                : <DataTable caption={isJobs ? copy.jobs : copy.invoices} columns={isJobs ? jobColumns : invoiceColumns} rows={records.data}
                    rowKey={(row) => row.id} query={isJobs ? undefined : query} />}
            <Pagination page={records} locale={locale} />
            {/* Taking the list away is the rarer task, so it waits below the list and leaves the top of a phone to the work. */}
            {(exportUrl || excelUrl) && <div className="mt-4 flex flex-wrap justify-end gap-2">
                {exportUrl && <FileLink href={exportUrl}>{copy.exportCsv}</FileLink>}
                {excelUrl && <FileLink href={excelUrl}>{copy.exportExcel}</FileLink>}
            </div>}
        </SalesInvoiceLayout>
    );
}
