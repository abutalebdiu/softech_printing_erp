import { useForm, useHttp, usePage } from '@inertiajs/react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import { Panel, screenGrid, screenSide } from '../layouts/BillScreen';
import { JobLayout, JobPaymentBadge, StageTrack, confirmDelivery, jobButton, jobCopy, jobDate, jobStatusTone, taka, type Assignee, type Job, type JobPayment, type JobShop, type JobStatus, type Options, type Priority, type Worker } from '../layouts/jobs';
import { LinkButton } from '../layouts/page';
import { salesCopy } from '../layouts/SalesInvoiceLayout';
import { fieldControl, fieldError, ManagementField, type Names } from '../layouts/ShopManagementLayout';
import { askConfirm } from '../layouts/confirm';
import { inventoryQuantity } from '../layouts/inventory';
import Icon, { type IconName } from '../shop/Icon';
import { Button, StatusBadge, IconLabel } from '../layouts/ui';
import useQrImage from '../layouts/useQrImage';
import WhatsAppSend from '../layouts/WhatsAppSend';

type Item = Names & { id: number; unit: string | null; quantity: string; price: string; total: string };
type Changed<T> = { from: T; to: T };
type Changes = { items?: (Names & { unit: string | null; from: string | null; to: string | null; price?: Changed<string> })[]; due?: Changed<string | null>;
    priority?: Changed<Priority>; customer?: Changed<string | null>; notes?: boolean };
type History = { id: number; from: JobStatus | null; to: JobStatus; actor: string | null; note: string | null; date: string; changes: Changes | null };
type Assignment = { url: string; lookupUrl: string; options: Options<Worker> };
type Tracking = { url: string; issued: string | null; active: boolean; until: string | null; canShare: boolean };
type Props = { shop: JobShop; job: Job; notes: string | null; items: Item[]; subtotal: string; history: History[];
    version: number; allowed: JobStatus[]; billedOpen: boolean; editUrl: string | null; statusUrl: string; indexUrl: string; assignment: Assignment | null;
    invoice: { url: string; posted: boolean } | null; tracking: Tracking; whatsappUrl: string | null };

/** The columns of the service lines once the card is wide enough for them. */
const columns = '@md:grid-cols-[minmax(0,1fr)_6rem_6.5rem_7rem]';

/** One thing about the job, under its name. */
function Fact({ icon, label, children }: { icon: IconName; label: string; children: ReactNode }) {
    return (
        <div className="min-w-0 rounded-control bg-slate-50 px-3 py-2">
            <dt className="flex items-center gap-2 text-sm text-muted"><Icon name={icon} className="size-4 shrink-0" />{label}</dt>
            <dd className="flex flex-wrap items-center gap-2 font-semibold wrap-anywhere">{children}</dd>
        </div>
    );
}

export default function JobDetails({ shop, job, notes, items, subtotal, history, version, allowed, billedOpen, editUrl, statusUrl, indexUrl, assignment, invoice, tracking, whatsappUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = jobCopy[locale];
    const count = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');

    return (
        <JobLayout plain shop={shop} title={job.number} backUrl={indexUrl} error={errors.status}
            actions={editUrl ? <LinkButton href={editUrl} icon="pen">{copy.edit}</LinkButton> : undefined}>
            <div className={screenGrid}>
                <div className="min-w-0 space-y-4">
                    <Panel icon="clipboard" title={copy.details} action={<span className="flex flex-wrap gap-2">
                        <StatusBadge tone={jobStatusTone[job.status]}>{copy.status[job.status]}</StatusBadge>
                        {job.priority === 'urgent' && <StatusBadge tone="danger">{copy.priority.urgent}</StatusBadge>}
                    </span>}>
                        <StageTrack status={job.status} locale={locale} />
                        <dl className="grid gap-2 @md:grid-cols-2">
                            <Fact icon="users" label={copy.customer}>{job.customer ?? copy.walkIn}</Fact>
                            <Fact icon="clock" label={copy.due}>
                                {job.due ? jobDate(job.due, locale) : copy.noDue}
                                {job.overdue && <StatusBadge tone="danger">{copy.overdue}</StatusBadge>}
                            </Fact>
                            <Fact icon="userPlus" label={copy.assignee}>
                                {job.assignee?.name ?? copy.unassigned}{job.assignee && !job.assignee.eligible && ' · ' + copy.inactiveWorker}
                            </Fact>
                            <Fact icon="calendar" label={copy.taken}>{jobDate(job.created, locale)}</Fact>
                        </dl>
                        {notes && <div className="rounded-control border border-dashed border-line px-3 py-2">
                            <p className="text-sm text-muted">{copy.notes}</p>
                            <p className="whitespace-pre-wrap wrap-anywhere">{notes}</p>
                        </div>}
                        {whatsappUrl && <p><WhatsAppSend url={whatsappUrl} locale={locale} /></p>}
                    </Panel>
                    <Panel icon="grid" title={<>{copy.selected}<span className="rounded-full bg-blue-100 px-2.5 text-base text-blue-800">{count.format(items.length)}</span></>}>
                        <div className="overflow-hidden rounded-card border border-line">
                            <div aria-hidden="true" className={'hidden gap-2 bg-blue-50 px-3 py-2 text-sm font-semibold @md:grid ' + columns}>
                                <span>{copy.service}</span><span>{copy.quantity}</span><span className="text-right">{copy.rate}</span><span className="text-right">{copy.amount}</span>
                            </div>
                            <ul className="divide-y divide-slate-200">
                                {items.map((item) => {
                                    const quantity = inventoryQuantity(item.quantity, locale) + ' ' + (item.unit ? copy.units[item.unit as keyof typeof copy.units] ?? item.unit : '');

                                    return <li key={item.id} className={'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-2 ' + columns}>
                                        <div className="min-w-0">
                                            <p className="wrap-anywhere font-medium">{locale === 'bn' ? item.name_bn : item.name_en ?? item.name_bn}</p>
                                            <p className="text-sm text-muted @md:hidden">{quantity} × {taka(item.price, locale)}</p>
                                        </div>
                                        <span className="hidden @md:block">{quantity}</span>
                                        <bdi className="hidden text-right @md:block">{taka(item.price, locale)}</bdi>
                                        <bdi className="text-right font-semibold wrap-anywhere">{taka(item.total, locale)}</bdi>
                                    </li>;
                                })}
                            </ul>
                        </div>
                        <p className="flex flex-wrap items-center justify-between gap-2 rounded-card border-t-2 border-dashed border-line bg-blue-50 px-4 py-3">
                            <span className="text-lg font-bold">{copy.subtotal}</span>
                            <bdi className="text-2xl font-bold text-blue-800 tabular-nums wrap-anywhere">{taka(subtotal, locale)}</bdi>
                        </p>
                    </Panel>
                </div>
                <div className={screenSide}>
                    {allowed.length > 0 && <StatusPanel key={version} allowed={allowed} version={version} url={statusUrl} payment={job.payment} />}
                    {(invoice || job.payment || billedOpen) && <Panel icon="receipt" title={copy.billTitle}>
                        {job.payment && <p><JobPaymentBadge payment={job.payment} locale={locale} /></p>}
                        {invoice && <div className="grid">
                            <LinkButton href={invoice.url} icon={invoice.posted ? 'receipt' : 'eye'} variant={invoice.posted ? 'secondary' : 'primary'}>
                                {invoice.posted ? salesCopy[locale].open : salesCopy[locale].preview}
                            </LinkButton>
                        </div>}
                        {billedOpen && <p className="text-sm text-muted">{copy.billedLocked}</p>}
                    </Panel>}
                    {assignment && <AssignmentPanel key={'assignment-' + version} assignment={assignment} current={job.assignee}
                        version={version} error={errors.assignment ?? errors.member_id} />}
                    <CustomerLink key={tracking.issued ?? ''} tracking={tracking} error={errors.tracking} />
                </div>
                <Panel icon="clock" title={copy.history}>
                    <ol>
                        {history.map((entry, index) => <li key={entry.id}
                            className="relative space-y-1 pb-4 pl-7 before:absolute before:top-4 before:bottom-0 before:left-[0.34rem] before:w-0.5 before:bg-blue-100 last:pb-0 last:before:hidden">
                            <span aria-hidden="true" className={'absolute top-1.5 left-0 size-3.5 rounded-full ' + (index === 0 ? 'bg-accent' : 'bg-blue-700')} />
                            <p className="font-semibold">{entry.changes ? copy.edited : <>{entry.from && copy.status[entry.from] + ' → '}{copy.status[entry.to]}</>}</p>
                            <p className="text-sm text-muted"><time dateTime={entry.date}>{jobDate(entry.date, locale)}</time>{entry.actor && ' · ' + entry.actor}</p>
                            {entry.note && <p className="wrap-anywhere text-sm">{entry.note}</p>}
                            {entry.changes && <ChangeList changes={entry.changes} />}
                        </li>)}
                    </ol>
                </Panel>
            </div>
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
                        : item.from === item.to ? amount(item.from, item.unit) : amount(item.from, item.unit) + ' → ' + amount(item.to, item.unit)}
                {item.price && ` · ${copy.rate} ${taka(item.price.from, locale)} → ${taka(item.price.to, locale)}`}
            </li>)}
            {changes.customer && <li>{copy.customer}: {changes.customer.from ?? copy.walkIn} → {changes.customer.to ?? copy.walkIn}</li>}
            {changes.due && <li>{copy.due}: {due(changes.due.from)} → {due(changes.due.to)}</li>}
            {changes.priority && <li>{copy.priorityLabel}: {copy.priority[changes.priority.from]} → {copy.priority[changes.priority.to]}</li>}
            {changes.notes && <li>{copy.notesChanged}</li>}
        </ul>
    );
}

/** Who does the work. The search box is only there when the shop has more people than the list holds. */
function AssignmentPanel({ assignment, current, version, error }: {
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
        <Panel icon="users" title={copy.assign}>
            {(assignment.options.hasMore || lookup.response) && <form role="search" onSubmit={(event) => void search(event)}>
                <label className="text-sm" htmlFor="worker-search">{copy.searchWorker}</label>
                <div className="flex gap-2">
                    <input id="worker-search" className={fieldControl + ' min-w-0'} maxLength={160} autoComplete="off" value={lookup.data.term}
                        onChange={(event) => lookup.setData('term', event.currentTarget.value)} />
                    <button type="submit" className={jobButton + ' mt-1'} disabled={lookup.processing || form.processing}><IconLabel icon="search">{copy.search}</IconLabel></button>
                </div>
            </form>}
            {failed && <p role="alert" className="text-sm text-danger">{copy.lookupFailed}</p>}
            {results.hasMore && <p className="text-sm text-muted">{copy.refine}</p>}
            {lookup.response && !results.entries.length && <p className="text-sm text-muted">{copy.noMatches}</p>}
            <form className="space-y-2" onSubmit={save}>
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
                {original !== form.data.member_id && <Button type="submit" className="w-full" disabled={form.processing}>
                    <IconLabel icon="check">{copy.saveAssignment}</IconLabel>
                </Button>}
            </form>
        </Panel>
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
        <Panel icon="link" title={copy.customerLink}>
            <p className="text-sm text-muted">{copy.linkHint}</p>
            {tracking.issued ? <NewLink url={tracking.issued} />
                : tracking.active && <p>{copy.linkActive} {tracking.until && copy.linkUntil.replace('{date}', jobDate(tracking.until, locale))}</p>}
            {!tracking.canShare && !tracking.active && <p className="text-sm text-muted">{copy.linkClosed}</p>}
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <div className="flex flex-wrap gap-2">
                {tracking.canShare && <button type="button" className={jobButton} disabled={form.processing} onClick={() => void make()}><IconLabel icon={tracking.active ? 'rotate' : 'link'}>
                    {tracking.active ? copy.linkRemake : copy.linkMake}
                </IconLabel></button>}
                {tracking.active && <button type="button" className={jobButton} disabled={form.processing} onClick={() => void stop()}><IconLabel icon="ban">{copy.linkStop}</IconLabel></button>}
            </div>
        </Panel>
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

/** The job's next step as one button. Cancelling is asked for separately, with its reason. */
function StatusPanel({ allowed, version, url, payment }: { allowed: JobStatus[]; version: number; url: string; payment?: JobPayment | null }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = jobCopy[locale];
    const form = useForm<{ status: JobStatus | ''; version: number; note: string }>({ status: '', version, note: '' });
    const [cancelling, setCancelling] = useState(false);
    const next = allowed.find((status) => status !== 'cancelled');

    async function move(status: JobStatus) {
        if (status === 'cancelled' && !(await askConfirm(copy.cancelConfirm, { danger: true }))) return;
        const confirmed = status === 'delivered' ? await confirmDelivery(payment, locale) : { confirm_unpaid: false };
        if (!confirmed) return;
        form.transform((data) => ({ ...data, status, ...confirmed }));
        form.post(url, { preserveScroll: true });
    }

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const status = cancelling ? 'cancelled' : next;
        if (status && !form.processing) void move(status);
    }

    return (
        <Panel icon="forward" title={copy.change}>
            <form onSubmit={submit} className="space-y-3">
                <ManagementField id="note" label={cancelling ? copy.cancelReason : copy.note} error={form.errors.note}>
                    <input id="note" className={fieldControl} maxLength={255} value={form.data.note} readOnly={form.processing} required={cancelling}
                        onChange={(event) => form.setData('note', event.currentTarget.value)} {...fieldError('note', form.errors.note)} />
                </ManagementField>
                {cancelling ? <>
                    <Button type="submit" variant="danger" className="w-full" disabled={form.processing}><IconLabel icon="ban">{copy.cancelJob}</IconLabel></Button>
                    <button type="button" className={textLink} disabled={form.processing} onClick={() => setCancelling(false)}><IconLabel icon="back">{copy.keepJob}</IconLabel></button>
                </> : <>
                    {next && next !== 'received' && <Button type="submit" className="w-full text-lg" disabled={form.processing}>
                        <IconLabel icon="check">{copy.advance[next]}</IconLabel>
                    </Button>}
                    {allowed.includes('cancelled') && <button type="button" className={textLink} disabled={form.processing} onClick={() => setCancelling(true)}>
                        <IconLabel icon="ban">{copy.cancelJob}</IconLabel>
                    </button>}
                </>}
            </form>
        </Panel>
    );
}
