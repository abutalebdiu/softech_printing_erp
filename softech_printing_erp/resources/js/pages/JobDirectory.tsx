import { Link, usePage } from '@inertiajs/react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import DataTable, { ListTools, type Column, type SortChoice } from '../layouts/DataTable';
import { expenseDate } from '../layouts/expenses';
import { JobLayout, JobPaymentBadge, jobCopy, jobStatusTone, type Job, type JobShop, type JobStatus } from '../layouts/jobs';
import { IconAction, LinkButton, RowActions, Tabs } from '../layouts/page';
import Pagination, { type Page } from '../layouts/Pagination';
import { dhakaDay, isFiltered, tableCopy, type ListQuery } from '../layouts/table';
import { EmptyState, IconLabel, StatusBadge } from '../layouts/ui';

type Props = { shop: JobShop; jobs: Page<Job>; query: ListQuery; customer: { name: string; url: string } | null; newUrl: string; allUrl: string; boardUrl: string;
    filters: { status: JobStatus | 'all' | 'unbilled'; selected: boolean; url: string }[] };

const listCopy = {
    bn: {
        search: 'কাজ খুঁজুন', state: 'অবস্থা', hint: 'কাজ নম্বর বা গ্রাহকের নাম', created: 'তৈরির তারিখ', overdue: 'সময় পার হয়েছে',
        action: 'খুলুন', view: 'খুলুন', newest: 'নতুন কাজ আগে', oldest: 'পুরোনো কাজ আগে', soonest: 'সময়সীমা কাছের আগে', latest: 'সময়সীমা দূরের আগে', noDue: '—',
    },
    en: {
        search: 'Find a job', state: 'Status', hint: 'Job number or customer name', created: 'Created', overdue: 'Overdue',
        action: 'Open', view: 'Open', newest: 'Newest first', oldest: 'Oldest first', soonest: 'Deadline, soonest first', latest: 'Deadline, latest first', noDue: '—',
    },
};

export default function JobDirectory({ shop, jobs, query, customer, newUrl, allUrl, boardUrl, filters }: Props) {
    const { locale, links } = usePage<SharedProps>().props;
    const copy = jobCopy[locale];
    const words = listCopy[locale];
    const day = (value: string) => <time className="whitespace-nowrap" dateTime={dhakaDay(value)}>{expenseDate(dhakaDay(value), locale)}</time>;

    const columns: Column<Job>[] = [
        { id: 'number', header: copy.number, cell: (job) => <Link href={job.url} className={textLink + ' whitespace-nowrap'}><bdi>{job.number}</bdi></Link> },
        {
            id: 'customer', header: copy.customer, cell: (job) => <>
                <span className="block">{job.customer ?? copy.walkIn}</span>
                {job.assignee && <span className="block text-sm text-slate-700">{job.assignee.name}{!job.assignee.eligible && ' · ' + copy.inactiveWorker}</span>}
            </>,
        },
        {
            id: 'status', header: words.state, cell: (job) => (
                <span className="inline-flex flex-wrap justify-end gap-1 md:justify-start">
                    <StatusBadge tone={jobStatusTone[job.status]} className="whitespace-nowrap">{copy.status[job.status]}</StatusBadge>
                    {job.priority === 'urgent' && <StatusBadge tone="danger" className="whitespace-nowrap">{copy.priority.urgent}</StatusBadge>}
                    {job.overdue && <StatusBadge tone="danger" className="whitespace-nowrap">{words.overdue}</StatusBadge>}
                    {job.payment && <JobPaymentBadge payment={job.payment} locale={locale} />}
                </span>
            ),
        },
        { id: 'due', header: copy.due, sortKey: 'due', startsIn: 'asc', cell: (job) => job.due ? day(job.due) : words.noDue },
        { id: 'created', header: words.created, sortKey: 'created', startsIn: 'desc', cell: (job) => day(job.created) },
        { id: 'action', header: words.action, end: true, cell: (job) => <RowActions><IconAction icon="eye" label={`${words.view}: ${job.number}`} href={job.url} /></RowActions> },
    ];
    const filterIcons = { all: 'list', unbilled: 'receipt', received: 'clipboard', processing: 'clock', ready: 'check', delivered: 'send', cancelled: 'ban' } as const;
    const choices: SortChoice[] = [
        { sort: 'created', dir: 'desc', label: words.newest }, { sort: 'created', dir: 'asc', label: words.oldest },
        { sort: 'due', dir: 'asc', label: words.soonest }, { sort: 'due', dir: 'desc', label: words.latest },
    ];

    return (
        <JobLayout shop={shop} title={copy.jobs} backUrl={links.dashboard} plain actions={<>
            <LinkButton href={boardUrl} icon="board">{copy.board}</LinkButton>
            <LinkButton href={newUrl} icon="plus" variant="accent">{copy.newJob}</LinkButton>
        </>}>
            {customer && <div className="my-2 flex flex-wrap gap-x-4">
                <Link href={customer.url} className={textLink}><IconLabel icon="users">{customer.name}</IconLabel></Link>
                <Link href={allUrl} className={textLink}><IconLabel icon="close">{copy.clearFilter}</IconLabel></Link>
            </div>}
            <Tabs label={copy.jobs} className="my-3" tabs={filters.map((filter) => ({
                href: filter.url, icon: filterIcons[filter.status], current: filter.selected,
                label: filter.status === 'all' ? copy.all : filter.status === 'unbilled' ? copy.notBilled : copy.status[filter.status],
            }))} />
            <ListTools label={words.search} hint={words.hint} query={query} total={jobs.total ?? jobs.data.length} choices={choices} dates />
            {jobs.data.length === 0
                ? <EmptyState message={isFiltered(query) ? tableCopy[locale].noMatch : copy.empty} />
                : <DataTable caption={copy.jobs} columns={columns} rows={jobs.data} rowKey={(job) => job.id} query={query} />}
            <Pagination page={jobs} locale={locale} />
        </JobLayout>
    );
}
