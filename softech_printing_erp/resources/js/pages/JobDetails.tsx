import { Link, useForm, useHttp, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { JobLayout, JobPaymentBadge, confirmDelivery, jobButton, jobCopy, jobDate, taka, type Assignee, type Job, type JobPayment, type JobShop, type JobStatus, type Options, type Priority, type Worker } from '../layouts/jobs';
import { salesCopy } from '../layouts/SalesInvoiceLayout';
import { fieldControl, fieldError, ManagementField, type Names } from '../layouts/ShopManagementLayout';
import { askConfirm } from '../layouts/confirm';
import { inventoryQuantity } from '../layouts/inventory';
import { StatusBadge, IconLabel } from '../layouts/ui';
import useQrImage from '../layouts/useQrImage';
import WhatsAppSend from '../layouts/WhatsAppSend';

type Item = Names & { id: number; unit: string | null; quantity: string; price: string; total: string };
type Changed<T> = { from: T; to: T };
type Changes = { items?: (Names & { unit: string | null; from: string | null; to: string | null })[]; due?: Changed<string | null>;
    priority?: Changed<Priority>; customer?: Changed<string | null>; notes?: boolean };
type History = { id: number; from: JobStatus | null; to: JobStatus; actor: string | null; note: string | null; date: string; changes: Changes | null };
type Assignment = { url: string; lookupUrl: string; options: Options<Worker> };
type Tracking = { url: string; issued: string | null; active: boolean; until: string | null; canShare: boolean };
type Props = { shop: JobShop; job: Job; notes: string | null; items: Item[]; subtotal: string; history: History[];
    version: number; allowed: JobStatus[]; billedOpen: boolean; editUrl: string | null; statusUrl: string; indexUrl: string; assignment: Assignment | null;
    invoice: { url: string; posted: boolean } | null; tracking: Tracking; whatsappUrl: string | null };

export default function JobDetails({ shop, job, notes, items, subtotal, history, version, allowed, billedOpen, editUrl, statusUrl, indexUrl, assignment, invoice, tracking, whatsappUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = jobCopy[locale];

    return (
        <JobLayout shop={shop} title={job.number} backUrl={indexUrl} error={errors.status}>
            <div className="my-2 space-y-1">
                <p className="font-semibold">{job.customer ?? copy.walkIn}</p>
                <p>{copy.status[job.status]} · {copy.priority[job.priority]}</p>
                <p>{copy.assignee} · {job.assignee?.name ?? copy.unassigned}
                    {job.assignee && !job.assignee.eligible && ' · ' + copy.inactiveWorker}</p>
                {job.due && <p>{copy.due} · {jobDate(job.due, locale)} {job.overdue && <StatusBadge tone="danger">{copy.overdue}</StatusBadge>}</p>}
                {job.payment && <p><JobPaymentBadge payment={job.payment} locale={locale} /></p>}
                {notes && <p className="mt-2 whitespace-pre-wrap wrap-anywhere text-slate-700">{notes}</p>}
                {whatsappUrl && <p><WhatsAppSend url={whatsappUrl} locale={locale} /></p>}
                {editUrl && <p><Link className={textLink} href={editUrl}><IconLabel icon="pen">{copy.edit}</IconLabel></Link></p>}
            </div>
            <section className="my-4 rounded-xl border border-slate-200 p-3">
                <h2 className="font-semibold">{copy.selected}</h2>
                <ul className="divide-y divide-slate-200">
                    {items.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <div className="min-w-0">
                            <p className="wrap-anywhere font-medium">{locale === 'bn' ? item.name_bn : item.name_en ?? item.name_bn}</p>
                            <p className="text-sm text-slate-600">{inventoryQuantity(item.quantity, locale)} {item.unit && (copy.units[item.unit as keyof typeof copy.units] ?? item.unit)}
                                {' × '}{taka(item.price, locale)}</p>
                        </div>
                        <bdi className="wrap-anywhere font-semibold">{taka(item.total, locale)}</bdi>
                    </li>)}
                </ul>
                <p className="flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-3 font-semibold">
                    <span>{copy.subtotal}</span><bdi className="wrap-anywhere">{taka(subtotal, locale)}</bdi>
                </p>
                {invoice && <Link className={primaryButton + ' mt-3 inline-flex items-center justify-center'} href={invoice.url}><IconLabel icon={invoice.posted ? 'receipt' : 'eye'}>{invoice.posted ? salesCopy[locale].open : salesCopy[locale].preview}</IconLabel></Link>}
            </section>
            {assignment && <AssignmentForm key={'assignment-' + version} assignment={assignment} current={job.assignee}
                version={version} error={errors.assignment ?? errors.member_id} />}
            {allowed.length > 0 && <StatusForm key={version} allowed={allowed} version={version} url={statusUrl} payment={job.payment} />}
            {billedOpen && <p className="mt-2 text-sm text-slate-700">{copy.billedLocked}</p>}
            <CustomerLink key={tracking.issued ?? ''} tracking={tracking} error={errors.tracking} />
            <section className="mt-5 rounded-xl border border-slate-200 p-3">
                <h2 className="font-semibold">{copy.history}</h2>
                <ol className="divide-y divide-slate-200">
                    {history.map((entry) => <li key={entry.id} className="space-y-1 py-2">
                        <p className="font-medium">{entry.changes ? copy.edited : <>{entry.from && copy.status[entry.from] + ' → '}{copy.status[entry.to]}</>}</p>
                        <p className="text-sm text-slate-600"><time dateTime={entry.date}>{jobDate(entry.date, locale)}</time>{entry.actor && ' · ' + entry.actor}</p>
                        {entry.note && <p className="wrap-anywhere text-sm">{entry.note}</p>}
                        {entry.changes && <ChangeList changes={entry.changes} />}
                    </li>)}
                </ol>
            </section>
        </JobLayout>
    );
}

/** What one correction changed, line by line. */
function ChangeList({ changes }: { changes: Changes }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = jobCopy[locale];
    const amount = (value: string, unit: string | null) => inventoryQuantity(value, locale) + ' ' + (unit ? copy.units[unit as keyof typeof copy.units] ?? unit : '');
    const due = (value: string | null) => value ? jobDate(value, locale) : copy.noDue;

    return (
        <ul className="list-disc ps-5 text-sm wrap-anywhere">
            {changes.items?.map((item, index) => <li key={index}>
                {locale === 'bn' ? item.name_bn : item.name_en ?? item.name_bn}{': '}
                {item.from === null ? amount(item.to ?? '0', item.unit) + ' · ' + copy.added
                    : item.to === null ? amount(item.from, item.unit) + ' · ' + copy.removed
                        : amount(item.from, item.unit) + ' → ' + amount(item.to, item.unit)}
            </li>)}
            {changes.customer && <li>{copy.customer}: {changes.customer.from ?? copy.walkIn} → {changes.customer.to ?? copy.walkIn}</li>}
            {changes.due && <li>{copy.due}: {due(changes.due.from)} → {due(changes.due.to)}</li>}
            {changes.priority && <li>{copy.priorityLabel}: {copy.priority[changes.priority.from]} → {copy.priority[changes.priority.to]}</li>}
            {changes.notes && <li>{copy.notesChanged}</li>}
        </ul>
    );
}

function AssignmentForm({ assignment, current, version, error }: {
    assignment: Assignment; current: Assignee | null; version: number; error?: string;
}) {
    const { locale } = usePage<SharedProps>().props;
    const copy = jobCopy[locale];
    const original = current?.id ?? null;
    const form = useForm<{ member_id: number | null; version: number }>({ member_id: original, version });
    const lookup = useHttp<{ term: string }, Options<Worker>>({ term: '' });
    const [selected, setSelected] = useState<Worker | null>(current);
    const [failed, setFailed] = useState(false);
    const results = lookup.response ?? assignment.options;
    const workers = new Map(results.entries.map((worker) => [worker.id, worker]));
    if (current) workers.set(current.id, current);
    if (selected) workers.set(selected.id, selected);

    async function search(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setFailed(false);
        try {
            await lookup.post(assignment.lookupUrl);
        } catch {
            setFailed(true);
        }
    }

    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.post(assignment.url, { preserveScroll: true });
    }

    return (
        <section className="my-4 space-y-3 rounded-xl border border-slate-200 p-3">
            <h2 className="font-semibold">{copy.assign}</h2>
            <form className="space-y-1" onSubmit={(event) => void search(event)}>
                <label className="text-sm" htmlFor="worker-search">{copy.searchWorker}</label>
                <div className="flex gap-2">
                    <input id="worker-search" className={fieldControl + ' min-w-0'} maxLength={160} autoComplete="off" value={lookup.data.term}
                        onChange={(event) => lookup.setData('term', event.currentTarget.value)} />
                    <button type="submit" className={jobButton + ' mt-1'} disabled={lookup.processing || form.processing}><IconLabel icon="search">{copy.search}</IconLabel></button>
                </div>
            </form>
            {failed && <p role="alert" className="text-sm text-red-800">{copy.lookupFailed}</p>}
            {results.hasMore && <p className="text-sm text-slate-600">{copy.refine}</p>}
            {lookup.response && !results.entries.length && <p className="text-sm text-slate-600">{copy.noMatches}</p>}
            <form className="space-y-3" onSubmit={save}>
                <ManagementField id="member_id" label={copy.assignee} error={error}>
                    <select id="member_id" className={fieldControl} value={form.data.member_id ?? ''} disabled={form.processing}
                        {...fieldError('member_id', error)} onChange={(event) => {
                            const value = event.currentTarget.value;
                            const worker = value ? workers.get(Number(value)) ?? null : null;
                            setSelected(worker);
                            form.setData('member_id', worker?.id ?? null);
                        }}>
                        <option value="">{copy.unassigned}</option>
                        {[...workers.values()].map((worker) => <option key={worker.id} value={worker.id}
                            disabled={worker.id === original && current?.eligible === false}>
                            {worker.name}{worker.id === original && current?.eligible === false && ' · ' + copy.inactiveWorker}
                        </option>)}
                    </select>
                </ManagementField>
                <button type="submit" className={primaryButton} disabled={form.processing || original === form.data.member_id}><IconLabel icon="check">{copy.saveAssignment}</IconLabel></button>
            </form>
        </section>
    );
}

/** The private page a customer can be given for this job. The link is shown only right after it is made. */
function CustomerLink({ tracking, error }: { tracking: Tracking; error?: string }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = jobCopy[locale];
    const form = useForm({});

    async function make() {
        if (tracking.active && !(await askConfirm(copy.linkRemakeConfirm))) return;
        form.post(tracking.url, { preserveScroll: true });
    }

    async function stop() {
        if (!(await askConfirm(copy.linkStopConfirm, { danger: true }))) return;
        form.delete(tracking.url, { preserveScroll: true });
    }

    return (
        <section className="my-4 space-y-3 rounded-xl border border-slate-200 p-3">
            <h2 className="font-semibold">{copy.customerLink}</h2>
            <p className="text-sm text-slate-600">{copy.linkHint}</p>
            {tracking.issued ? <NewLink url={tracking.issued} />
                : tracking.active && <p>{copy.linkActive} {tracking.until && copy.linkUntil.replace('{date}', jobDate(tracking.until, locale))}</p>}
            {!tracking.canShare && !tracking.active && <p className="text-sm text-slate-700">{copy.linkClosed}</p>}
            {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
            <div className="flex flex-wrap gap-2">
                {tracking.canShare && <button type="button" className={jobButton} disabled={form.processing} onClick={() => void make()}><IconLabel icon={tracking.active ? 'rotate' : 'link'}>
                    {tracking.active ? copy.linkRemake : copy.linkMake}
                </IconLabel></button>}
                {tracking.active && <button type="button" className={jobButton} disabled={form.processing} onClick={() => void stop()}><IconLabel icon="ban">{copy.linkStop}</IconLabel></button>}
            </div>
        </section>
    );
}

function NewLink({ url }: { url: string }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = jobCopy[locale];
    const qr = useQrImage(url);
    const [notice, setNotice] = useState<'linkCopied' | 'linkCopyFailed' | null>(null);

    async function copyLink() {
        try {
            await navigator.clipboard.writeText(url);
            setNotice('linkCopied');
        } catch {
            setNotice('linkCopyFailed');
        }
    }

    return (
        <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-3">
            <p className="font-semibold">{copy.linkOnce}</p>
            <label htmlFor="customer-link" className="block text-sm">{copy.linkLabel}</label>
            <input id="customer-link" readOnly value={url} dir="ltr" className={fieldControl + ' text-sm'} onFocus={(event) => event.currentTarget.select()} />
            <button type="button" className={jobButton} onClick={() => void copyLink()}><IconLabel icon="copy">{copy.linkCopy}</IconLabel></button>
            {notice && <p role="status" className="text-sm">{copy[notice]}</p>}
            {qr && <div className="space-y-1">
                <img src={qr} alt={copy.linkQr} className="size-40 rounded border border-blue-200 bg-white [image-rendering:pixelated]" />
                <p className="text-sm text-slate-600">{copy.linkQrHint}</p>
            </div>}
        </div>
    );
}

function StatusForm({ allowed, version, url, payment }: { allowed: JobStatus[]; version: number; url: string; payment?: JobPayment | null }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = jobCopy[locale];
    const form = useForm<{ status: JobStatus | ''; version: number; note: string }>({ status: '', version, note: '' });

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!form.data.status || (form.data.status === 'cancelled' && !(await askConfirm(copy.cancelConfirm, { danger: true })))) return;
        const confirmed = form.data.status === 'delivered' ? await confirmDelivery(payment, locale) : { confirm_unpaid: false };
        if (!confirmed) return;
        form.transform((data) => ({ ...data, ...confirmed }));
        form.post(url, { preserveScroll: true });
    }

    return (
        <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-200 p-3">
            <ManagementField id="status" label={copy.next}>
                <select id="status" required className={fieldControl} value={form.data.status} disabled={form.processing}
                    onChange={(event) => form.setData('status', event.currentTarget.value as JobStatus | '')}>
                    <option value="">{copy.chooseStatus}</option>
                    {allowed.map((status) => <option key={status} value={status}>{copy.status[status]}</option>)}
                </select>
            </ManagementField>
            <ManagementField id="note" label={form.data.status === 'cancelled' ? copy.cancelReason : copy.note} error={form.errors.note}>
                <input id="note" className={fieldControl} maxLength={255} value={form.data.note} readOnly={form.processing} required={form.data.status === 'cancelled'}
                    onChange={(event) => form.setData('note', event.currentTarget.value)} {...fieldError('note', form.errors.note)} />
            </ManagementField>
            <button type="submit" className={primaryButton} disabled={form.processing || !form.data.status}><IconLabel icon="check">{copy.change}</IconLabel></button>
        </form>
    );
}
