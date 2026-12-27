import { Link, router, usePage } from '@inertiajs/react';
import { useState, type DragEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { JobLayout, JobPaymentBadge, confirmDelivery, jobButton, jobCopy, jobDate, type Job, type JobShop, type JobStatus } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import { IconLabel, StatusBadge } from '../layouts/ui';

type Card = Job & { version: number; next: JobStatus | null; moveUrl: string };
type Column = { status: JobStatus; jobs: Page<Card> };
type Props = { shop: JobShop; columns: Column[]; newUrl: string; indexUrl: string };

export default function JobBoard({ shop, columns, newUrl, indexUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = jobCopy[locale];
    const [dragged, setDragged] = useState<Card | null>(null);
    const [saving, setSaving] = useState(false);

    async function move(card: Card) {
        if (saving || !card.next) return;
        setDragged(null);
        const confirmed = card.next === 'delivered' ? await confirmDelivery(card.payment, locale) : { confirm_unpaid: false };
        if (!confirmed) return;
        router.post(card.moveUrl, { status: card.next, version: card.version, ...confirmed }, {
            preserveScroll: true,
            onStart: () => setSaving(true),
            onFinish: () => setSaving(false),
        });
    }

    function drag(event: DragEvent<HTMLElement>, job: Card) {
        if (!job.next || saving) {
            event.preventDefault();
            return;
        }
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(job.id));
        setDragged(job);
    }

    return (
        <JobLayout shop={shop} title={copy.board} backUrl={indexUrl} error={errors.status}>
            <Link href={newUrl} className={primaryButton + ' mb-4 ml-3 inline-flex items-center'}><IconLabel icon="plus">{copy.newJob}</IconLabel></Link>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
                {columns.map(({ status, jobs }) => <section key={status} data-status={status} aria-labelledby={'column-' + status}
                    onDragOver={(event) => {
                        if (dragged?.next !== status || saving) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                    }} onDrop={(event) => {
                        if (dragged?.next !== status || event.dataTransfer.getData('text/plain') !== String(dragged.id)) return;
                        event.preventDefault();
                        void move(dragged);
                    }} className={'min-w-0 rounded-xl border p-3 ' + (dragged?.next === status ? 'border-blue-500 bg-blue-50' : 'border-slate-200 bg-slate-50')}>
                    <h2 id={'column-' + status} className="font-semibold">{copy.status[status]}</h2>
                    {jobs.data.length === 0 ? <p className="mt-2 text-sm text-slate-600">{copy.empty}</p> : <ul className="mt-2 space-y-2">
                        {jobs.data.map((job) => <li key={job.id} draggable={!!job.next && !saving} onDragStart={(event) => drag(event, job)}
                            onDragEnd={() => setDragged(null)} className="min-w-0 space-y-1 rounded-lg border border-slate-200 bg-white p-2">
                            <Link href={job.url} className={textLink + ' wrap-anywhere'}>{job.number}</Link>
                            <p className="wrap-anywhere text-sm">{job.customer ?? copy.walkIn}</p>
                            <p className="wrap-anywhere text-sm text-slate-700">{job.assignee?.name ?? copy.unassigned}
                                {job.assignee && !job.assignee.eligible && ' · ' + copy.inactiveWorker}</p>
                            {job.priority === 'urgent' && <p className="text-sm font-medium text-amber-900">{copy.priority.urgent}</p>}
                            {job.payment && <p><JobPaymentBadge payment={job.payment} locale={locale} /></p>}
                            {job.due && <p className="text-sm text-slate-700">{copy.due} · {jobDate(job.due, locale)}</p>}
                            {job.overdue && <p><StatusBadge tone="danger">{copy.overdue}</StatusBadge></p>}
                            {job.next && <button type="button" className={jobButton + ' mt-1 w-full text-sm'} disabled={saving}
                                aria-label={job.number + ' · ' + copy.move + ' ' + copy.status[job.next]} onClick={() => void move(job)}>
                                {copy.move} {copy.status[job.next]}
                            </button>}
                        </li>)}
                    </ul>}
                    <Pagination page={jobs} locale={locale} />
                </section>)}
            </div>
        </JobLayout>
    );
}
