import { router, usePage } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import type { SharedProps } from '../layouts/AccountLayout';
import { transferButton } from '../layouts/TransferLayout';
import { Button, Card, Notice, StatusBadge } from '../layouts/ui';
import { openPdfPreview, PreviewError, type PdfPreviewFile, type PreviewFailure } from './drawPdf';
import { orderCopy } from './orderCopy';
import { paperDots, pictureUrl, printPages, type PrintPage } from './printPages';
import { chosenPages, cleanRange, MAX_COPIES, papers, PRINT_PAGE_LIMIT, printSequence, sheetCount, type Paper, type Sides } from './printPlan';

export type Job = {
    id: number; name: string | null; kind: 'image' | 'pdf' | null; previewUrl: string | null; downloadUrl: string | null; unscanned: boolean;
    colour: boolean; copies: number; sides: Sides; paper: Paper; range: string | null; printed: boolean;
};
export type OrderState = 'new' | 'printing' | 'ready' | 'done';
export type Order = {
    id: number; number: number; name: string; mobile: string | null; state: OrderState; counter: string; at: string;
    jobs: Job[]; startUrl: string; printedUrl: string; doneUrl: string;
};

export const stateTone = { new: 'info', printing: 'warning', ready: 'success', done: 'muted' } as const;

type Setting = { include: boolean; colour: boolean; copies: number; range: string };
type Opened = PdfPreviewFile | PreviewFailure;

const segment = 'min-h-11 border-2 border-line px-3 font-semibold first:rounded-l-control last:rounded-r-control aria-pressed:border-blue-700 aria-pressed:bg-blue-700 aria-pressed:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';

const fill = (text: string, values: Record<string, string>) => Object.entries(values).reduce((out, [key, value]) => out.replace(':' + key, value), text);

/** The received picture or PDF, one page at a time, as it will look: grey when it is to be printed in black and white. */
function Preview({ job, document: opened, pages, gray }: { job: Job | undefined; document: Opened | undefined; pages: number[] | null; gray: boolean }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = orderCopy[locale];
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const sheet = useRef<HTMLDivElement>(null);
    const [index, setIndex] = useState(0);
    const list = pages ?? [1];
    const at = Math.min(index, list.length - 1);
    const page = list[at];
    const pdf = typeof opened === 'object' ? opened : null;

    useEffect(() => {
        const place = sheet.current;
        if (!pdf || !place) return;
        let current = true;
        pdf.draw(page, place.clientWidth).then((canvas) => {
            if (!current) return;
            canvas.className = 'block h-auto w-full bg-white';
            place.replaceChildren(canvas);
        }, () => undefined);

        return () => {
            current = false;
        };
    }, [pdf, page]);

    return (
        <Card title={copy.preview}>
            {!job?.previewUrl ? <p className="text-muted">{copy.noPreview}</p> : <div className="space-y-2">
                <p className="wrap-anywhere font-semibold"><bdi>{job.name}</bdi></p>
                <div className={'max-h-[60dvh] overflow-auto rounded-control border border-line bg-slate-100' + (gray ? ' grayscale' : '')}>
                    {job.kind === 'image' ? <img src={job.previewUrl} alt={job.name ?? ''} referrerPolicy="no-referrer" className="mx-auto block h-auto max-w-full" />
                        : typeof opened === 'string' ? <p className="p-3">{opened === 'password' ? copy.password : copy.unreadable}</p>
                            : <><div ref={sheet} />{!pdf && <p role="status" className="p-3">{copy.reading}</p>}</>}
                </div>
                {job.kind === 'pdf' && pdf && list.length > 1 && <div className="flex items-center justify-between gap-2">
                    <Button variant="secondary" disabled={at === 0} onClick={() => setIndex(at - 1)}>{copy.previous}</Button>
                    <span className="font-semibold tabular-nums">{numbers.format(page)} / {numbers.format(pdf.pages)}</span>
                    <Button variant="secondary" disabled={at === list.length - 1} onClick={() => setIndex(at + 1)}>{copy.next}</Button>
                </div>}
            </div>}
        </Card>
    );
}

/** One order opened for printing. Give it a `key` of the order so that another order starts afresh. */
export default function OrderWork({ order, onBusy }: { order: Order; onBusy: (busy: boolean) => void }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = orderCopy[locale];
    const localeName = locale === 'bn' ? 'bn-BD' : 'en-BD';
    const numbers = new Intl.NumberFormat(localeName);
    const token = new Intl.NumberFormat(localeName, { minimumIntegerDigits: 3, useGrouping: false }).format(order.number);
    const [settings, setSettings] = useState<Record<number, Setting>>(() => Object.fromEntries(order.jobs.map((job) => [job.id, {
        include: !job.printed, colour: job.colour, copies: job.copies, range: job.range ?? '',
    }])));
    const [sides, setSides] = useState<Sides>(order.jobs[0]?.sides ?? 1);
    const [paper, setPaper] = useState<Paper>(order.jobs[0]?.paper ?? 'A4');
    const [documents, setDocuments] = useState<Record<number, Opened>>({});
    const [shown, setShown] = useState(order.jobs.find((job) => job.name !== null)?.id ?? 0);
    const [preparing, setPreparing] = useState<{ done: number; total: number } | null>(null);
    const [pending, setPending] = useState<{ ids: number[]; colour: boolean; pages: number } | null>(null);
    const [problem, setProblem] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const addresses = useRef<string[]>([]);
    const top = useRef<HTMLElement>(null);

    useEffect(() => {
        top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, []);

    // Each PDF is opened once, for its page count, its preview and its printing, and closed when the order is left.
    useEffect(() => {
        const controller = new AbortController();
        for (const job of order.jobs) {
            if (job.kind !== 'pdf' || !job.previewUrl) continue;
            openPdfPreview(job.previewUrl, controller.signal).then(
                (opened) => {
                    if (!controller.signal.aborted) setDocuments((all) => ({ ...all, [job.id]: opened }));
                },
                (error: unknown) => {
                    if (!controller.signal.aborted) setDocuments((all) => ({ ...all, [job.id]: error instanceof PreviewError ? error.code : 'failed' }));
                },
            );
        }

        return () => {
            controller.abort();
            addresses.current.forEach((address) => URL.revokeObjectURL(address));
        };
        // The order's files do not change while it is open; only how far it has got does.
    }, [order.id]);

    function change(id: number, part: Partial<Setting>) {
        setSettings((all) => ({ ...all, [id]: { ...all[id], ...part } }));
        setShown(id);
        setPending(null);
        setProblem(null);
    }

    /** The pages a job would print now; null while its PDF is not read or its range cannot be. */
    function pagesOf(job: Job): number[] | null {
        if (job.kind === 'image') return [1];
        const opened = documents[job.id];

        return typeof opened === 'object' ? chosenPages(settings[job.id].range, opened.pages) : null;
    }

    const chosen = (colour: boolean) => order.jobs.flatMap((job) => {
        const setting = settings[job.id];
        const pages = job.name !== null && setting.include && setting.colour === colour ? pagesOf(job) : null;

        return pages ? [{ job, pages, copies: setting.copies }] : [];
    });
    const total = (set: ReturnType<typeof chosen>) => set.reduce((sum, item) => sum + item.pages.length * item.copies, 0);
    const black = chosen(false);
    const colour = chosen(true);
    const sheets = [...black, ...colour].reduce((sum, item) => sum + sheetCount(item.pages.length, item.copies, sides), 0);
    const badRange = order.jobs.some((job) => {
        const opened = documents[job.id];

        return settings[job.id].include && typeof opened === 'object' && chosenPages(settings[job.id].range, opened.pages) === null;
    });
    const reading = order.jobs.some((job) => job.kind === 'pdf' && job.previewUrl && settings[job.id].include && documents[job.id] === undefined);

    async function print(set: ReturnType<typeof chosen>, inColour: boolean) {
        setProblem(null);
        setPending(null);
        if (total(set) > PRINT_PAGE_LIMIT) {
            setProblem(fill(copy.tooMany, { limit: numbers.format(PRINT_PAGE_LIMIT) }));

            return;
        }
        const count = set.reduce((sum, item) => sum + item.pages.length, 0);
        let done = 0;
        addresses.current.forEach((address) => URL.revokeObjectURL(address));
        addresses.current = [];
        setPreparing({ done, total: count });
        try {
            const drawn: Map<number, string>[] = [];
            for (const { job, pages } of set) {
                const own = new Map<number, string>();
                for (const page of pages) {
                    let address: string;
                    if (job.kind === 'image') {
                        const response = await fetch(job.previewUrl!, { redirect: 'error', referrerPolicy: 'no-referrer', headers: { 'X-Requested-With': 'XMLHttpRequest' } });
                        if (!response.ok) throw new Error('file');
                        const file = await response.blob();
                        const bitmap = await createImageBitmap(file);
                        address = await pictureUrl(bitmap, paper, file.type === 'image/png' ? 'image/png' : 'image/jpeg');
                        bitmap.close();
                    } else {
                        const canvas = await (documents[job.id] as PdfPreviewFile).drawForPrint(page, paperDots(paper));
                        address = await pictureUrl(canvas, paper, 'image/png');
                        canvas.width = canvas.height = 0;
                    }
                    addresses.current.push(address);
                    own.set(page, address);
                    setPreparing({ done: ++done, total: count });
                }
                drawn.push(own);
            }
            const sequence: PrintPage[] = printSequence(set, sides).map((entry) => entry === null ? null
                : { url: drawn[entry.file].get(entry.page)!, photo: set[entry.file].job.kind === 'image' });
            await printPages(sequence, paper, !inColour, `${copy.token} ${token}`);
            setPending({ ids: set.map((item) => item.job.id), colour: inColour, pages: total(set) });
            if (order.state === 'new') post(order.startUrl, {});
        } catch {
            setProblem(copy.printFailed);
        } finally {
            setPreparing(null);
        }
    }

    function post(url: string, data: Parameters<typeof router.post>[1], done?: () => void) {
        onBusy(true);
        setSaving(true);
        router.post(url, data, {
            preserveScroll: true, preserveState: true,
            onSuccess: () => done?.(),
            onError: (errors) => setProblem(Object.values(errors)[0] ?? copy.printFailed),
            onFinish: () => {
                setSaving(false);
                onBusy(false);
            },
        });
    }

    function confirmPrinted() {
        if (!pending) return;
        const jobs = order.jobs.filter((job) => pending.ids.includes(job.id)).map((job) => ({
            id: job.id, colour: settings[job.id].colour, copies: settings[job.id].copies,
            range: cleanRange(settings[job.id].range) || null, pages: pagesOf(job)?.length ?? null,
        }));
        post(order.printedUrl, { sides, paper, jobs }, () => setPending(null));
    }

    const current = order.jobs.find((job) => job.id === shown);

    return (
        <section ref={top} className="grid scroll-mt-20 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]" aria-label={`${copy.token} ${token}`}>
            <Card title={<>{copy.token} {token} · <bdi>{order.name}</bdi></>} actions={<StatusBadge tone={stateTone[order.state]}>{copy.states[order.state]}</StatusBadge>}>
                <div className="space-y-3">
                    <p className="text-muted"><bdi>{order.counter}</bdi>{order.mobile && <> · <a href={`tel:${order.mobile}`} dir="ltr" className="inline-flex min-h-11 items-center font-semibold text-blue-800 underline">{order.mobile}</a></>}</p>
                    {order.jobs.map((job) => {
                        const setting = settings[job.id];
                        const opened = documents[job.id];
                        const pages = job.kind === 'image' ? 1 : typeof opened === 'object' ? opened.pages : null;
                        const failed = typeof opened === 'string' ? opened : null;

                        return job.name === null ? (
                            <div key={job.id} className="flex flex-wrap items-center gap-2 rounded-card border border-line p-3">
                                <span>{copy.gone}</span>
                                {job.printed && <StatusBadge tone="success">{copy.printed}</StatusBadge>}
                            </div>
                        ) : (
                            <div key={job.id} className={'space-y-3 rounded-card border p-3 ' + (shown === job.id ? 'border-2 border-blue-700' : 'border-line')} data-job={job.id}>
                                <div className="flex flex-wrap items-center gap-2">
                                    <label className="inline-flex size-11 items-center justify-center">
                                        <input type="checkbox" className="size-6" checked={setting.include} aria-label={`${copy.include}: ${job.name}`}
                                            onChange={(event) => change(job.id, { include: event.currentTarget.checked })} />
                                    </label>
                                    <button type="button" className="min-h-11 min-w-0 wrap-anywhere text-start font-bold" aria-pressed={shown === job.id} onClick={() => setShown(job.id)}><bdi>{job.name}</bdi></button>
                                    <span className="text-muted">{pages === null ? (failed ? '' : copy.reading) : `${numbers.format(pages)} ${copy.pages}`}</span>
                                    {job.printed && <StatusBadge tone="success">{copy.printed}</StatusBadge>}
                                    {job.unscanned && <StatusBadge tone="warning">{copy.unscanned}</StatusBadge>}
                                </div>
                                {failed && <div className="flex flex-wrap items-center gap-2">
                                    <p role="alert" className="text-danger">{failed === 'password' ? copy.password : copy.unreadable}</p>
                                    {!job.printed && <Button variant="secondary" disabled={saving}
                                        onClick={() => post(order.printedUrl, { sides, paper, jobs: [{ id: job.id, colour: setting.colour, copies: setting.copies, range: null, pages: null }] })}>{copy.outside}</Button>}
                                </div>}
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                                    <div className="inline-flex" role="group" aria-label={copy.colourGroup}>
                                        <button type="button" className={segment} aria-pressed={!setting.colour} onClick={() => change(job.id, { colour: false })}>{copy.black}</button>
                                        <button type="button" className={segment} aria-pressed={setting.colour} onClick={() => change(job.id, { colour: true })}>{copy.colour}</button>
                                    </div>
                                    <div className="inline-flex items-center gap-2">
                                        <span className="font-semibold">{copy.copies}</span>
                                        <Button variant="secondary" className="min-w-11" aria-label={copy.fewer} disabled={setting.copies <= 1} onClick={() => change(job.id, { copies: setting.copies - 1 })}>−</Button>
                                        <span className="min-w-8 text-center text-xl font-bold tabular-nums" data-copies>{numbers.format(setting.copies)}</span>
                                        <Button variant="secondary" className="min-w-11" aria-label={copy.more} disabled={setting.copies >= MAX_COPIES} onClick={() => change(job.id, { copies: setting.copies + 1 })}>+</Button>
                                    </div>
                                    {job.kind === 'pdf' && pages !== null && pages > 1 && <label className="inline-flex items-center gap-2">
                                        <span className="font-semibold">{copy.range}</span>
                                        <input type="text" inputMode="numeric" maxLength={100} placeholder={copy.allPages} value={setting.range}
                                            aria-invalid={chosenPages(setting.range, pages) === null ? true : undefined}
                                            className="min-h-11 w-32 rounded-control border border-field bg-white px-3 aria-invalid:border-danger"
                                            onChange={(event) => change(job.id, { range: event.currentTarget.value })} />
                                    </label>}
                                    <a href={job.downloadUrl!} className={transferButton}>{copy.download}</a>
                                </div>
                            </div>
                        );
                    })}

                    {order.jobs.some((job) => job.name !== null) && <div className="space-y-3 border-t-2 border-dashed border-line pt-3">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                            <label className="inline-flex items-center gap-2">
                                <span className="font-semibold">{copy.paper}</span>
                                <select className="min-h-11 rounded-control border border-field bg-white px-3" value={paper} onChange={(event) => { setPaper(event.currentTarget.value as Paper); setPending(null); }}>
                                    {Object.keys(papers).map((name) => <option key={name} value={name}>{name}</option>)}
                                </select>
                            </label>
                            <div className="inline-flex" role="group" aria-label={copy.sidesGroup}>
                                <button type="button" className={segment} aria-pressed={sides === 1} onClick={() => { setSides(1); setPending(null); }}>{copy.oneSide}</button>
                                <button type="button" className={segment} aria-pressed={sides === 2} onClick={() => { setSides(2); setPending(null); }}>{copy.twoSides}</button>
                            </div>
                        </div>
                        {badRange ? <Notice tone="error">{copy.rangeWrong}</Notice>
                            : <p role="status" data-sum>{fill(copy.sum, { black: numbers.format(total(black)), colour: numbers.format(total(colour)), sheets: numbers.format(sheets) })}</p>}
                        <div className="flex flex-wrap gap-2">
                            {black.length > 0 && <Button disabled={badRange || reading || preparing !== null} onClick={() => void print(black, false)}>{fill(copy.printBlack, { pages: numbers.format(total(black)) })}</Button>}
                            {colour.length > 0 && <Button disabled={badRange || reading || preparing !== null} onClick={() => void print(colour, true)}>{fill(copy.printColour, { pages: numbers.format(total(colour)) })}</Button>}
                        </div>
                        {preparing && <p role="status">{fill(copy.preparing, { done: numbers.format(preparing.done), total: numbers.format(preparing.total) })}</p>}
                        <p className="text-sm text-muted">{copy.printerHint}</p>
                    </div>}

                    {problem && <Notice tone="error">{problem}</Notice>}
                    {pending && <div role="alertdialog" aria-labelledby="print-question" className="space-y-3 rounded-card border-2 border-warning bg-warning-tint p-3">
                        <p id="print-question" className="font-bold">{fill(copy.ask, { token, kind: pending.colour ? copy.colour : copy.black, pages: numbers.format(pending.pages) })}</p>
                        <div className="flex flex-wrap gap-2">
                            <Button disabled={saving} onClick={confirmPrinted}>{copy.yes}</Button>
                            <Button variant="secondary" onClick={() => setPending(null)}>{copy.no}</Button>
                        </div>
                    </div>}
                    {(order.state === 'printing' || order.state === 'ready') && <div className="border-t-2 border-dashed border-line pt-3">
                        <Button variant="accent" disabled={saving} onClick={() => post(order.doneUrl, {})}>{copy.handOver}</Button>
                    </div>}
                </div>
            </Card>
            <Preview key={shown} job={current} document={documents[shown]} pages={current && current.name !== null ? pagesOf(current) : null}
                gray={current ? !settings[current.id].colour : false} />
        </section>
    );
}
