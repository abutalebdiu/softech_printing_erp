import { Link, usePage } from '@inertiajs/react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { JobLayout, jobCopy, jobDate, type Job, type JobShop, type JobStatus } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';

type Props = { shop: JobShop; jobs: Page<Job>; customer: { name: string; url: string } | null; newUrl: string; allUrl: string; boardUrl: string;
    filters: { status: JobStatus | 'all'; selected: boolean; url: string }[] };

export default function JobDirectory({ shop, jobs, customer, newUrl, allUrl, boardUrl, filters }: Props) {
    const { locale, links } = usePage<SharedProps>().props;
    const copy = jobCopy[locale];

    return (
        <JobLayout shop={shop} title={copy.jobs} backUrl={links.dashboard}>
            <div className="my-2 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-x-4">
                    <Link href={boardUrl} className={textLink}>{copy.board}</Link>
                    {customer && <><Link href={customer.url} className={textLink}>{customer.name}</Link>
                        <Link href={allUrl} className={textLink}>{copy.clearFilter}</Link></>}
                </div>
                <Link href={newUrl} className={primaryButton + ' inline-flex items-center'}>{copy.newJob}</Link>
            </div>
            <nav aria-label={copy.jobs} className="mb-4 flex flex-wrap gap-x-5 border-b border-slate-200">
                {filters.map((filter) => <Link key={filter.status} href={filter.url} aria-current={filter.selected ? 'page' : undefined}
                    className={textLink + ' aria-[current=page]:underline'}>{filter.status === 'all' ? copy.all : copy.status[filter.status]}</Link>)}
            </nav>
            {jobs.data.length === 0 ? <p className="text-slate-600">{copy.empty}</p> : <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                {jobs.data.map((job) => <li key={job.id}>
                    <Link className="flex min-h-13 flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-blue-50" href={job.url}>
                        <span className="min-w-0">
                            <bdi className="wrap-anywhere font-semibold text-blue-900">{job.number}</bdi>
                            <span className="block wrap-anywhere text-sm text-slate-700">{job.customer ?? copy.walkIn}</span>
                            {job.assignee && <span className="block wrap-anywhere text-sm text-slate-700">{job.assignee.name}
                                {!job.assignee.eligible && ' · ' + copy.inactiveWorker}</span>}
                        </span>
                        <span className="text-sm text-slate-700">{copy.status[job.status]}{job.priority === 'urgent' && ' · ' + copy.priority.urgent}
                            {job.due && <span className="block">{copy.due} · {jobDate(job.due, locale)}</span>}</span>
                    </Link>
                </li>)}
            </ul>}
            <Pagination page={jobs} locale={locale} />
        </JobLayout>
    );
}
