import { Head, Link, router, usePage } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { LanguageSwitch, textLink, type SharedProps } from '../layouts/AccountLayout';
import { downloadPhoto } from '../photo/exports';
import { slipCopy, type SlipCopy } from '../voterslip/copy';
import {
    addToBatch, areasOf, centres, checkRows, daysUntil, FIELDS, latestExpiry, LIMITS, lookup, looksGarbled, partsOf, PER_SHEET_CHOICES, readPdfRows, readTable, REQUIRED,
    sampleCsv, toBanglaDigits, votersAt, withCentres,
    type Field, type Ignored, type Mapping, type PerSheet, type SlipLang, type Table, type Voter,
} from '../voterslip/model';
import { batchPdf } from '../voterslip/pdf';
import { readCommissionList } from '../voterslip/commission';
import { PdfReadError, readPdf } from '../voterslip/pdfRead';
import { browserStore, destroy, isExpired, open, readMeta, seal, VaultError, type VaultMeta, type VaultStore } from '../voterslip/vault';

type State = 'active' | 'scheduled' | 'expired' | 'revoked';
type Authorization = {
    state: State; reference: string | null; authority: string | null; election: string | null; scope: string | null;
    valid_from: string | null; valid_to: string | null; retention_days: number | null;
};
type Props = {
    shop: { id: number; name_bn: string; name_en: string | null };
    authorization: Authorization;
    allowed: boolean;
    planRunning: boolean;
    batches: { units: number; at: string }[];
    today: string;
    limits: { batch: number; rows: number };
    printedUrl: string;
    datasetUrl: string;
    backUrl: string;
};
type Phase = 'checking' | 'none' | 'locked' | 'open' | 'unsupported';
type WipeReason = 'manual' | 'expired' | 'authorization_ended';

const IDLE_MS = 10 * 60 * 1000;
const control = 'block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700';
const secondaryButton = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 px-4 font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';
const primaryButton = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-blue-800 px-5 font-semibold text-white hover:bg-blue-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60';
const dangerButton = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-red-700 bg-white px-4 font-semibold text-red-800 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:opacity-60';
const card = 'space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5';
const stateStyle: Record<State, string> = {
    active: 'bg-green-100 text-green-900', scheduled: 'bg-blue-100 text-blue-900', expired: 'bg-slate-200 text-slate-800', revoked: 'bg-red-100 text-red-900',
};

function Card({ id, title, children }: { id: string; title: string; children: ReactNode }) {
    return (
        <section aria-labelledby={id} className={card}>
            <h2 id={id} className="text-xl font-semibold text-slate-950">{title}</h2>
            {children}
        </section>
    );
}

function Message({ tone, children }: { tone: 'info' | 'problem'; children: ReactNode }) {
    return (
        <p role={tone === 'problem' ? 'alert' : 'status'} className={'rounded-lg border px-3 py-2 ' + (tone === 'problem' ? 'border-red-300 bg-red-50 text-red-900' : 'border-blue-200 bg-blue-50 text-blue-950')}>
            {children}
        </p>
    );
}

/** Sends a count or a date to the server and says whether it was accepted. Never a voter. */
function send(url: string, data: Record<string, string | number>): Promise<string | null> {
    return new Promise((resolve) => {
        router.post(url, data, {
            preserveScroll: true, preserveState: true, only: ['batches'],
            onSuccess: () => resolve(null),
            onError: (errors) => resolve(Object.values(errors)[0] ?? 'error'),
            onFinish: () => resolve('error'),
        });
    });
}

export default function VoterSlips({ shop, authorization, allowed, planRunning, batches, today, printedUrl, datasetUrl, backUrl }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = slipCopy[locale];
    const store = useMemo<VaultStore>(() => browserStore(shop.id), [shop.id]);
    const [phase, setPhase] = useState<Phase>('checking');
    const [meta, setMeta] = useState<VaultMeta | null>(null);
    const [voters, setVoters] = useState<Voter[] | null>(null);
    const [notice, setNotice] = useState<{ text: string; problem: boolean } | null>(null);
    const [busy, setBusy] = useState(false);
    const number = useMemo(() => new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD'), [locale]);
    const day = (value: string) => new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeZone: 'Asia/Dhaka' }).format(new Date(value + 'T12:00:00+06:00'));
    const noticeRef = useRef<HTMLDivElement>(null);

    function say(text: string, problem = false) {
        setNotice({ text, problem });
        window.setTimeout(() => noticeRef.current?.focus(), 0);
    }

    async function wipe(reason: WipeReason, found: VaultMeta): Promise<boolean> {
        setBusy(true);
        try {
            await destroy(store);
        } catch (error) {
            say(error instanceof VaultError && error.code === 'blocked' ? copy.local.blocked : copy.local.notDeleted, true);
            setBusy(false);

            return false;
        }
        setVoters(null);
        setMeta(null);
        setPhase('none');
        setBusy(false);
        say(reason === 'expired' ? copy.local.wipedExpired : reason === 'authorization_ended' ? copy.local.wipedEnded : copy.local.wipedManual);
        void send(datasetUrl, { event: 'wiped', rows: found.rows, reason });

        return true;
    }

    useEffect(() => {
        let current = true;
        (async () => {
            try {
                const found = await readMeta(store);
                if (!current) return;
                if (found === null) return setPhase('none');
                if (isExpired(found, today)) return void (await wipe('expired', found));
                if (!allowed) return void (await wipe('authorization_ended', found));
                setMeta(found);
                setPhase('locked');
            } catch (error) {
                if (current) setPhase(error instanceof VaultError && error.code === 'unsupported' ? 'unsupported' : 'none');
            }
        })();

        return () => {
            current = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (phase !== 'open') return;
        const lock = () => {
            setVoters(null);
            setPhase('locked');
            say(copy.local.idleLocked);
        };
        let timer = window.setTimeout(lock, IDLE_MS);
        const restart = () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(lock, IDLE_MS);
        };
        const events = ['pointerdown', 'keydown', 'scroll'] as const;
        events.forEach((name) => window.addEventListener(name, restart, { passive: true }));

        return () => {
            window.clearTimeout(timer);
            events.forEach((name) => window.removeEventListener(name, restart));
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [phase, copy]);

    const name = locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn;
    const help = !planRunning && authorization.state === 'active' ? copy.auth.planLapsed : copy.auth.help[authorization.state];

    return (
        <>
            <Head title={copy.title} />
            <a href="#main" className="sr-only rounded-lg bg-white px-4 py-3 font-semibold text-blue-800 focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50">{copy.skip}</a>
            <header className="border-b border-slate-200 bg-white">
                <nav className="mx-auto flex min-h-17 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
                    <Link href={backUrl} className={textLink}>{copy.workspace}</Link>
                    <LanguageSwitch />
                </nav>
            </header>
            <main id="main" className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6 lg:py-9">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{copy.title}</h1>
                    <p className="mt-1 font-medium text-blue-900">{name}</p>
                    <p className="mt-2 max-w-3xl text-slate-700">{copy.lead}</p>
                </div>

                <Card id="rules-title" title={copy.rulesTitle}>
                    <ul className="list-disc space-y-1 ps-5 text-slate-800">{copy.rules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
                </Card>

                <Card id="auth-title" title={copy.auth.title}>
                    <p className={'inline-flex rounded-lg px-3 py-1.5 font-semibold ' + stateStyle[authorization.state]}>{copy.auth.states[authorization.state]}</p>
                    <p className="text-slate-800">{help}</p>
                    <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[14rem_1fr]">
                        <dt className="font-medium text-slate-700">{copy.auth.reference}</dt><dd dir="ltr" className="text-left">{authorization.reference}</dd>
                        <dt className="font-medium text-slate-700">{copy.auth.authority}</dt><dd>{authorization.authority}</dd>
                        <dt className="font-medium text-slate-700">{copy.auth.election}</dt><dd>{authorization.election}</dd>
                        <dt className="font-medium text-slate-700">{copy.auth.scope}</dt><dd>{authorization.scope}</dd>
                        <dt className="font-medium text-slate-700">{copy.auth.from}</dt><dd>{authorization.valid_from && day(authorization.valid_from)}</dd>
                        <dt className="font-medium text-slate-700">{copy.auth.to}</dt><dd>{authorization.valid_to && day(authorization.valid_to)}</dd>
                        <dt className="font-medium text-slate-700">{copy.auth.retention}</dt><dd>{number.format(authorization.retention_days ?? 0)} {copy.auth.days}</dd>
                    </dl>
                </Card>

                <div ref={noticeRef} tabIndex={-1} className="outline-none">{notice && <Message tone={notice.problem ? 'problem' : 'info'}>{notice.text}</Message>}</div>

                <Card id="local-title" title={copy.local.title}>
                    {phase === 'checking' && <p className="text-slate-700">{copy.local.checking}</p>}
                    {phase === 'unsupported' && <Message tone="problem">{copy.local.unsupported}</Message>}
                    {phase === 'none' && <p className="text-slate-800">{copy.local.none}</p>}
                    {(phase === 'locked' || phase === 'open') && meta && (
                        <>
                            <p className="font-medium text-slate-900">
                                {number.format(meta.rows)} {copy.local.rows} · {copy.local.keepUntil} {day(meta.expiresOn)} {copy.local.until}
                            </p>
                            {phase === 'locked' && (
                                <Unlock copy={copy} store={store} onOpen={(list) => { setVoters(list); setPhase('open'); setNotice(null); }} />
                            )}
                            <div className="flex flex-wrap gap-3">
                                {phase === 'open' && <button type="button" className={secondaryButton} onClick={() => { setVoters(null); setPhase('locked'); }}>{copy.local.lock}</button>}
                                <button type="button" className={dangerButton} disabled={busy}
                                    onClick={() => window.confirm(copy.local.wipeConfirm) && void wipe('manual', meta)}>{busy ? copy.local.wiping : copy.local.wipe}</button>
                            </div>
                        </>
                    )}
                </Card>

                {phase === 'none' && (
                    allowed ? (
                        <LoadList copy={copy} locale={locale} store={store} authorization={authorization} today={today} datasetUrl={datasetUrl}
                            onKept={(list, kept) => { setVoters(list); setMeta(kept); setPhase('open'); setNotice(null); }} />
                    ) : (
                        <Card id="load-title" title={copy.load.title}><p className="text-slate-800">{copy.load.closed}</p></Card>
                    )
                )}

                {phase === 'open' && voters && allowed && (
                    <Desk copy={copy} locale={locale} voters={voters} election={authorization.election ?? ''} today={today} printedUrl={printedUrl} />
                )}

                <Card id="history-title" title={copy.history.title}>
                    <p className="max-w-2xl text-slate-700">{copy.history.help}</p>
                    {batches.length === 0 ? <p className="text-slate-800">{copy.history.empty}</p> : (
                        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                            {batches.map((batch, index) => (
                                <li key={index} className="flex flex-wrap justify-between gap-2 p-3">
                                    <span className="font-semibold text-slate-900">{number.format(batch.units)} {copy.history.slips}</span>
                                    <span className="text-slate-700">{new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' }).format(new Date(batch.at.replace(' ', 'T') + 'Z'))}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>
            </main>
        </>
    );
}

function Unlock({ copy, store, onOpen }: { copy: SlipCopy; store: VaultStore; onOpen: (voters: Voter[]) => void }) {
    const [passphrase, setPassphrase] = useState('');
    const [problem, setProblem] = useState<string | null>(null);
    const [working, setWorking] = useState(false);

    async function submit(event: FormEvent) {
        event.preventDefault();
        setWorking(true);
        setProblem(null);
        try {
            const list = await open(store, passphrase);
            setPassphrase('');
            onOpen(list);
        } catch (error) {
            setProblem(error instanceof VaultError && error.code === 'wrongPassphrase' ? copy.local.wrong : copy.local.damaged);
        } finally {
            setWorking(false);
        }
    }

    return (
        <form onSubmit={submit} className="max-w-md space-y-3" noValidate>
            <div className="space-y-1.5">
                <label htmlFor="unlock-pass" className="block font-semibold text-slate-900">{copy.local.passphrase}</label>
                <input id="unlock-pass" type="password" autoComplete="off" className={control} value={passphrase} aria-invalid={problem !== null}
                    aria-describedby={problem ? 'unlock-problem' : 'unlock-hint'} onChange={(event) => setPassphrase(event.currentTarget.value)} />
                <p id="unlock-hint" className="text-sm text-slate-600">{copy.local.passphraseHint}</p>
                {problem && <p id="unlock-problem" role="alert" className="text-sm font-medium text-red-800">{problem}</p>}
            </div>
            <button type="submit" className={primaryButton} disabled={working || passphrase === ''}>{working ? copy.local.opening : copy.local.open}</button>
        </form>
    );
}

function LoadList({ copy, locale, store, authorization, today, datasetUrl, onKept }: {
    copy: SlipCopy; locale: 'bn' | 'en'; store: VaultStore; authorization: Authorization; today: string; datasetUrl: string;
    onKept: (voters: Voter[], meta: VaultMeta) => void;
}) {
    const text = copy.load;
    const [table, setTable] = useState<Table | null>(null);
    const [mapping, setMapping] = useState<Mapping>({});
    const [fileProblem, setFileProblem] = useState<string | null>(null);
    const [fromPdf, setFromPdf] = useState(false);
    const [ignored, setIgnored] = useState<Ignored | null>(null);
    const [pages, setPages] = useState(0);
    const [commission, setCommission] = useState<{ unread: number; files: number } | null>(null);
    const [centreFor, setCentreFor] = useState<Record<string, string>>({});
    const [reading, setReading] = useState<{ page: number; pages: number; file: number; files: number } | null>(null);
    const [fixed, setFixed] = useState({ centre: '', area: '' });
    const readId = useRef(0);
    const fileInput = useRef<HTMLInputElement>(null);
    const [passphrase, setPassphrase] = useState('');
    const [again, setAgain] = useState('');
    const [until, setUntil] = useState('');
    const [agree, setAgree] = useState(false);
    const [working, setWorking] = useState(false);
    const [problems, setProblems] = useState<Record<string, string>>({});
    const number = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const latest = latestExpiry(today, authorization.valid_to ?? today, authorization.retention_days ?? 0);
    /** For a Commission list the rows get one more cell, the centre typed for the row's area; any other list is shown as it was read. */
    const areas = useMemo(() => (commission && table ? areasOf(table.rows, 3) : []), [commission, table]);
    const view = useMemo<Table | null>(() => {
        if (!table || !commission) return table;
        const names = text.columnNames;

        return {
            header: [names.serial, names.name, names.voterNo, names.area, names.centre], rows: withCentres(table.rows, 3, centreFor),
            mapping: { serial: 0, name: 1, voterNo: 2, area: 3, centre: 4 }, columns: 5,
        };
    }, [table, commission, centreFor, text]);
    const activeMapping = commission && view ? view.mapping : mapping;
    const checked = useMemo(() => (view ? checkRows(view.rows, activeMapping, fromPdf ? 1 : view.header ? 2 : 1, fixed) : null), [view, activeMapping, fromPdf, fixed]);
    const columnName = (index: number) => (view?.header?.[index] ? view.header[index] : text.column + ' ' + number.format(index + 1));

    useEffect(() => () => {
        readId.current++;
    }, []);

    /** Shows why a file was not taken. The chosen file is forgotten, so choosing the same file again starts a new reading. */
    function refuse(message: string) {
        setReading(null);
        setFileProblem(message);
        if (fileInput.current) fileInput.current.value = '';
    }

    function stopReading() {
        readId.current++;
        refuse(text.stopped);
    }

    function explain(error: unknown): string {
        const code = error instanceof PdfReadError ? error.code : 'damaged';

        return code === 'password' ? text.pdfPassword : code === 'noText' ? text.pdfNoText : code === 'stopped' ? text.stopped : text.pdfDamaged;
    }

    /** Takes the rows of one or more Commission lists: serial, name, voter number and area. The centre is typed per area. */
    function takeCommission(rows: string[][], unread: number, files: number, total: number) {
        const names = text.columnNames;
        const found: Table = { header: [names.serial, names.name, names.voterNo, names.area], rows, mapping: { serial: 0, name: 1, voterNo: 2, area: 3 }, columns: 4 };
        setTable(found);
        setMapping(found.mapping);
        setIgnored(null);
        setCommission({ unread, files });
        setCentreFor({});
        setPages(total);
        setFromPdf(true);
    }

    async function readFromPdf(file: File, id: number) {
        setReading({ page: 0, pages: 0, file: 1, files: 1 });
        try {
            const result = await readPdf(file, (page, total) => {
                if (readId.current === id) setReading({ page, pages: total, file: 1, files: 1 });
            }, () => readId.current !== id);
            if (readId.current !== id) return;
            setReading(null);
            if (result.truncated) return refuse(text.pdfTruncated);
            const listed = readCommissionList(result.layout);
            if (listed) {
                if (listed.rows.length === 0) return refuse(text.empty);

                return takeCommission(listed.rows, listed.unread, 1, result.pages);
            }
            if (looksGarbled(result.lines)) return refuse(text.pdfGarbled);
            const read = readPdfRows(result.lines);
            if (read.table.rows.length === 0) return refuse(result.pieces <= result.pages * 4 ? text.pdfNoText : text.empty);
            setTable(read.table);
            setMapping(read.table.mapping);
            setIgnored(read.ignored);
            setPages(result.pages);
            setFromPdf(true);
        } catch (error) {
            if (readId.current !== id) return;
            refuse(explain(error));
        }
    }

    /** Several Commission PDFs at once, one after the other. Each must be a Commission list; the first that is not stops the reading. */
    async function readFromPdfs(files: File[], id: number) {
        const rows: string[][] = [];
        let unread = 0;
        let total = 0;
        for (const [index, file] of files.entries()) {
            if (readId.current !== id) return;
            if (file.size > LIMITS.file) return refuse(file.name + ': ' + text.tooBig);
            setReading({ page: 0, pages: 0, file: index + 1, files: files.length });
            let result: Awaited<ReturnType<typeof readPdf>>;
            try {
                result = await readPdf(file, (page, pages) => {
                    if (readId.current === id) setReading({ page, pages, file: index + 1, files: files.length });
                }, () => readId.current !== id);
            } catch (error) {
                if (readId.current !== id) return;

                return refuse(file.name + ': ' + explain(error));
            }
            if (readId.current !== id) return;
            if (result.truncated) return refuse(file.name + ': ' + text.pdfTruncated);
            const listed = readCommissionList(result.layout);
            if (!listed || listed.rows.length === 0) return refuse(file.name + ': ' + text.notCommission);
            for (const row of listed.rows) rows.push(row);
            unread += listed.unread;
            total += result.pages;
            if (rows.length > LIMITS.rows) return refuse(text.tooMany);
        }
        setReading(null);
        takeCommission(rows, unread, files.length, total);
    }

    async function pick(chosen: FileList | null) {
        const files = chosen ? [...chosen] : [];
        const id = ++readId.current;
        setFileProblem(null);
        setTable(null);
        setIgnored(null);
        setCommission(null);
        setCentreFor({});
        setFromPdf(false);
        setReading(null);
        setFixed({ centre: '', area: '' });
        setProblems({});
        const isPdf = (file: File) => /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
        if (files.length > 1) {
            if (files.length > LIMITS.files) return refuse(text.tooManyFiles);
            if (!files.every(isPdf)) return refuse(text.mixedFiles);

            return readFromPdfs(files, id);
        }
        const file = files[0];
        if (!file) return;
        if (file.size > LIMITS.file) return refuse(text.tooBig);
        if (isPdf(file)) return readFromPdf(file, id);
        let content: string;
        try {
            content = await file.text();
        } catch {
            return refuse(text.unreadable);
        }
        const read = readTable(content);
        if (read.rows.length === 0) return refuse(text.empty);
        setTable(read);
        setMapping(read.mapping);
    }

    function sample() {
        downloadPhoto(new Blob(['\ufeff' + sampleCsv()], { type: 'text/csv;charset=utf-8' }), 'voter-list-sample.csv');
    }

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (!checked || working) return;
        const found: Record<string, string> = {};
        if ([...passphrase].length < LIMITS.passphrase) found.passphrase = text.passShort;
        else if (passphrase !== again) found.again = text.passDiffer;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || until < today || until > latest) found.until = text.untilBad;
        if (!agree) found.agree = text.agree;
        if (commission && areas.some((area) => (centreFor[area] ?? '').trim() === '')) found.centres = text.centresNeeded;
        if (checked.voters.length === 0 || checked.tooMany || REQUIRED.some((field) => activeMapping[field] === undefined && !(field === 'centre' && fixed.centre.trim() !== ''))) found.columns = checked.tooMany ? text.tooMany : text.nothingKept;
        setProblems(found);
        const first = Object.keys(found)[0];
        if (first) return void document.getElementById(first === 'centres' ? 'centre-0' : 'load-' + first)?.focus();

        setWorking(true);
        const refused = await send(datasetUrl, { event: 'imported', rows: checked.voters.length, expires_on: until });
        if (refused !== null) {
            setProblems({ until: refused === 'error' ? text.failed : refused });
            setWorking(false);

            return;
        }
        try {
            const kept = await seal(store, checked.voters, passphrase, until, new Date());
            const list = checked.voters;
            setPassphrase('');
            setAgain('');
            setTable(null);
            onKept(list, kept);
        } catch {
            setProblems({ agree: text.failed });
            setWorking(false);
        }
    }

    return (
        <Card id="load-title" title={text.title}>
            <form onSubmit={submit} className="space-y-5" noValidate>
                <div className="space-y-1.5">
                    <label htmlFor="load-file" className="block font-semibold text-slate-900">{text.file}</label>
                    <input id="load-file" ref={fileInput} type="file" multiple accept=".csv,.tsv,.txt,.pdf,text/csv,text/plain,application/pdf" className={control + ' py-2'} aria-describedby="load-file-hint" onChange={(event) => void pick(event.currentTarget.files)} />
                    <p id="load-file-hint" className="text-sm text-slate-600">{text.fileHint}</p>
                    {fileProblem && <p role="alert" className="text-sm font-medium text-red-800">{fileProblem}</p>}
                    {reading && (
                        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-800">
                            <p role="status" className="font-medium">{text.reading}</p>
                            {reading.files > 1 && <p aria-hidden="true">{text.readingFile} {number.format(reading.file)} / {number.format(reading.files)}</p>}
                            {reading.pages > 0 && <p aria-hidden="true">{text.readingPage} {number.format(reading.page)} / {number.format(reading.pages)}</p>}
                            <button type="button" className={secondaryButton} onClick={stopReading}>{text.stopReading}</button>
                        </div>
                    )}
                    <p className="text-sm text-slate-600">{text.sampleHint}</p>
                    <button type="button" className={secondaryButton} onClick={sample}>{text.sample}</button>
                </div>

                {view && checked && (
                    <>
                        <fieldset className="min-w-0 space-y-3">
                            <legend className="font-semibold text-slate-900">{commission ? text.centresTitle : text.columns}</legend>
                            {commission ? (
                                <>
                                    <div className="grid gap-3 sm:grid-cols-2">
                                        {areas.map((area, index) => (
                                            <div key={area} className="min-w-0 space-y-1.5">
                                                <label htmlFor={'centre-' + index} className="block font-medium text-slate-900 wrap-anywhere">{text.centreFor}: {area === '' ? text.noArea : area}</label>
                                                <input id={'centre-' + index} type="text" maxLength={LIMITS.centre} className={control} value={centreFor[area] ?? ''} aria-describedby="centres-hint"
                                                    aria-invalid={problems.centres !== undefined && (centreFor[area] ?? '').trim() === ''} onChange={(event) => {
                                                        const typed = event.currentTarget.value;
                                                        setCentreFor((current) => ({ ...current, [area]: typed }));
                                                    }} />
                                            </div>
                                        ))}
                                    </div>
                                    <p id="centres-hint" className="text-sm text-slate-600">{text.centresHint}</p>
                                    {problems.centres && <p role="alert" className="text-sm font-medium text-red-800">{problems.centres}</p>}
                                </>
                            ) : (
                                <>
                                    <div className="grid gap-3 sm:grid-cols-2">
                                        {FIELDS.map((field: Field) => (
                                            <div key={field} className="min-w-0 space-y-1.5">
                                                <label htmlFor={'map-' + field} className="block font-medium text-slate-900">{text.fields[field]}</label>
                                                <select id={'map-' + field} className={control} value={mapping[field] ?? ''}
                                                    onChange={(event) => {
                                                        const chosen = event.currentTarget.value;
                                                        setMapping((current) => {
                                                            const next = { ...current };
                                                            if (chosen === '') delete next[field];
                                                            else next[field] = Number(chosen);

                                                            return next;
                                                        });
                                                    }}>
                                                    <option value="">{text.noColumn}</option>
                                                    {Array.from({ length: view.columns }, (_, index) => <option key={index} value={index}>{columnName(index)}</option>)}
                                                </select>
                                                {(field === 'centre' || field === 'area') && mapping[field] === undefined && (
                                                    <>
                                                        <label htmlFor={'fixed-' + field} className="block text-sm font-medium text-slate-800">{text.fixed}</label>
                                                        <input id={'fixed-' + field} type="text" maxLength={field === 'centre' ? LIMITS.centre : LIMITS.area} className={control} value={fixed[field]}
                                                            aria-describedby="fixed-hint" onChange={(event) => {
                                                                const typed = event.currentTarget.value;
                                                                setFixed((current) => ({ ...current, [field]: typed }));
                                                            }} />
                                                    </>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                    {(mapping.centre === undefined || mapping.area === undefined) && <p id="fixed-hint" className="text-sm text-slate-600">{text.fixedHint}</p>}
                                </>
                            )}
                            {(view.header === null || fromPdf) && (
                                <div className="min-w-0">
                                    {commission && <Message tone="info">{text.commissionNote}</Message>}
                                    {commission && commission.unread > 0 && <Message tone="problem">{number.format(commission.unread)} {text.commissionUnread}</Message>}
                                    {fromPdf && <Message tone="info">{text.pdfCheck}</Message>}
                                    <p className="text-sm font-medium text-slate-700">{text.sampleRows}</p>
                                    <div className="overflow-x-auto"><table className="min-w-full border-collapse text-sm">
                                        <thead><tr>{Array.from({ length: view.columns }, (_, index) => <th key={index} scope="col" className="border border-slate-200 px-2 py-1 text-start">{columnName(index)}</th>)}</tr></thead>
                                        <tbody>{view.rows.slice(0, fromPdf ? 3 : 2).map((row, at) => <tr key={at}>{Array.from({ length: view.columns }, (_, index) => <td key={index} className="border border-slate-200 px-2 py-1">{row[index]}</td>)}</tr>)}</tbody>
                                    </table></div>
                                </div>
                            )}
                        </fieldset>

                        <div id="load-columns" tabIndex={-1} className="space-y-2" aria-live="polite">
                            <p className="font-medium text-slate-900">
                                {commission && commission.files > 1 && number.format(commission.files) + text.filesRead + ' · '}{fromPdf && number.format(pages) + ' ' + text.pdfPages + ' · '}{text.summary}: {number.format(checked.rowsRead)} · {text.kept}: {number.format(checked.voters.length)} · {text.skipped}: {number.format(checked.rowsRead - checked.voters.length)}
                            </p>
                            {checked.tooMany && <Message tone="problem">{text.tooMany}</Message>}
                            {!checked.tooMany && checked.voters.length === 0 && <Message tone="problem">{text.nothingKept}</Message>}
                            {problems.columns && <Message tone="problem">{problems.columns}</Message>}
                            {checked.issues.length > 0 && (
                                <details className="rounded-lg border border-slate-200 p-3">
                                    <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-slate-900">{text.issueTitle}</summary>
                                    <ul className="mt-2 space-y-1 text-sm text-slate-800">
                                        {(Object.keys(checked.counts) as (keyof typeof checked.counts)[]).filter((code) => checked.counts[code] > 0).map((code) => (
                                            <li key={code} className="font-medium">{text.issues[code]}: {number.format(checked.counts[code])}</li>
                                        ))}
                                    </ul>
                                    <ul className="mt-2 space-y-0.5 text-sm text-slate-700">
                                        {checked.issues.map((issue, index) => <li key={index}>{fromPdf ? text.row : text.line} {number.format(issue.line)}: {text.issues[issue.code]}</li>)}
                                    </ul>
                                </details>
                            )}
                            {ignored && ignored.rowLike > 0 && <Message tone="problem">{number.format(ignored.rowLike)} {text.rowLike}</Message>}
                            {ignored && ignored.count > 0 && (
                                <details className="rounded-lg border border-slate-200 p-3" open={ignored.rowLike > 0}>
                                    <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-slate-900">{text.ignoredTitle}: {number.format(ignored.count)} {text.ignoredLines}</summary>
                                    <p className="mt-2 text-sm text-slate-700">{text.ignoredHelp}</p>
                                    <ul className="mt-2 space-y-0.5 text-sm text-slate-800">
                                        {ignored.samples.map((sample, index) => <li key={index}>{sample}</li>)}
                                    </ul>
                                </details>
                            )}
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <label htmlFor="load-passphrase" className="block font-semibold text-slate-900">{text.pass}</label>
                                <input id="load-passphrase" type="password" autoComplete="new-password" className={control} value={passphrase} aria-invalid={!!problems.passphrase}
                                    aria-describedby="load-pass-hint" onChange={(event) => setPassphrase(event.currentTarget.value)} />
                                <p id="load-pass-hint" className="text-sm text-slate-600">{text.passHint}</p>
                                {problems.passphrase && <p role="alert" className="text-sm font-medium text-red-800">{problems.passphrase}</p>}
                            </div>
                            <div className="space-y-1.5">
                                <label htmlFor="load-again" className="block font-semibold text-slate-900">{text.passAgain}</label>
                                <input id="load-again" type="password" autoComplete="new-password" className={control} value={again} aria-invalid={!!problems.again}
                                    onChange={(event) => setAgain(event.currentTarget.value)} />
                                {problems.again && <p role="alert" className="text-sm font-medium text-red-800">{problems.again}</p>}
                            </div>
                        </div>

                        <div className="max-w-sm space-y-1.5">
                            <label htmlFor="load-until" className="block font-semibold text-slate-900">{text.until}</label>
                            <input id="load-until" type="date" required min={today} max={latest} className={control} value={until} aria-invalid={!!problems.until}
                                aria-describedby="load-until-hint" onChange={(event) => setUntil(event.currentTarget.value)} />
                            <p id="load-until-hint" className="text-sm text-slate-600">{text.untilHint} {text.untilRange} {daysUntil(latest, today) >= 0 && new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeZone: 'Asia/Dhaka' }).format(new Date(latest + 'T12:00:00+06:00'))}</p>
                            {problems.until && <p role="alert" className="text-sm font-medium text-red-800">{problems.until}</p>}
                        </div>

                        <div>
                            <label className="flex min-h-11 items-start gap-3 font-medium text-slate-900">
                                <input id="load-agree" type="checkbox" className="mt-1 size-5 shrink-0" checked={agree} aria-invalid={!!problems.agree} onChange={(event) => setAgree(event.currentTarget.checked)} />
                                {text.agree}
                            </label>
                            {problems.agree && <p role="alert" className="text-sm font-medium text-red-800">{problems.agree}</p>}
                        </div>

                        <button type="submit" className={primaryButton} disabled={working}>{working ? text.working : text.submit}</button>
                    </>
                )}
            </form>
        </Card>
    );
}

function Desk({ copy, locale, voters, election, today, printedUrl }: {
    copy: SlipCopy; locale: 'bn' | 'en'; voters: Voter[]; election: string; today: string; printedUrl: string;
}) {
    const [centre, setCentre] = useState('');
    const [query, setQuery] = useState('');
    const [batch, setBatch] = useState<Voter[]>([]);
    const [lang, setLang] = useState<SlipLang>(locale);
    const [date, setDate] = useState('');
    const [perSheet, setPerSheet] = useState<PerSheet>(8);
    const [making, setMaking] = useState(false);
    const [result, setResult] = useState<{ text: string; problem: boolean } | null>(null);
    const [placeAt, setPlaceAt] = useState('');
    const [areaResult, setAreaResult] = useState<{ text: string; problem: boolean } | null>(null);
    const places = useMemo(() => centres(voters), [voters]);
    const place = placeAt === '' ? null : places[Number(placeAt)] ?? null;
    const parts = useMemo(() => (place ? partsOf(votersAt(voters, place.area, place.centre)) : []), [voters, place]);
    const answer = useMemo(() => lookup(voters, query, centre === '' ? null : centre), [voters, query, centre]);
    const number = useMemo(() => new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD'), [locale]);
    const digits = (value: string) => (locale === 'bn' ? toBanglaDigits(value) : value);

    async function make() {
        if (batch.length === 0 || making) return;
        setMaking(true);
        setResult(null);
        try {
            const pdf = await batchPdf(batch, lang, election, date, perSheet);
            downloadPhoto(pdf, 'voter-slips-' + today + '-' + batch.length + '.pdf');
            const refused = await send(printedUrl, { batch: crypto.randomUUID(), count: batch.length });
            setBatch([]);
            setResult(refused === null ? { text: copy.batch.done, problem: false } : { text: refused === 'error' ? copy.batch.failed : refused, problem: true });
        } catch {
            setResult({ text: copy.batch.failed, problem: true });
        } finally {
            setMaking(false);
        }
    }

    /** The slips of one place, one part at a time (at most 500 to a PDF). Each PDF is counted like any other batch. */
    async function makePart(index: number) {
        const part = parts[index];
        if (!part || making) return;
        setMaking(true);
        setAreaResult(null);
        try {
            const pdf = await batchPdf(part, lang, election, date, perSheet);
            downloadPhoto(pdf, 'voter-slips-' + today + '-area-' + (index + 1) + 'of' + parts.length + '.pdf');
            const refused = await send(printedUrl, { batch: crypto.randomUUID(), count: part.length });
            setAreaResult(refused === null ? { text: copy.area.done, problem: false } : { text: refused === 'error' ? copy.batch.failed : refused, problem: true });
        } catch {
            setAreaResult({ text: copy.batch.failed, problem: true });
        } finally {
            setMaking(false);
        }
    }

    return (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Card id="find-title" title={copy.find.title}>
                <div className="space-y-1.5">
                    <label htmlFor="find-centre" className="block font-semibold text-slate-900">{copy.find.centre}</label>
                    <select id="find-centre" className={control} value={centre} onChange={(event) => setCentre(event.currentTarget.value)}>
                        <option value="">{copy.find.allCentres}</option>
                        {[...new Set(places.map((place) => place.centre))].map((name) => <option key={name} value={name}>{name}</option>)}
                    </select>
                </div>
                <div className="space-y-1.5">
                    <label htmlFor="find-query" className="block font-semibold text-slate-900">{copy.find.query}</label>
                    <input id="find-query" type="search" autoComplete="off" maxLength={120} className={control} value={query} aria-describedby="find-hint"
                        onChange={(event) => setQuery(event.currentTarget.value)} />
                    <p id="find-hint" className="text-sm text-slate-600">{copy.find.hint}</p>
                </div>
                <div aria-live="polite" className="space-y-2">
                    {answer.kind === 'short' && <p className="text-slate-700">{copy.find.short}</p>}
                    {answer.kind === 'needCentre' && <p className="text-slate-700">{copy.find.needCentre}</p>}
                    {answer.kind === 'found' && answer.voters.length === 0 && <p className="text-slate-700">{copy.find.none}</p>}
                    {answer.kind === 'found' && answer.voters.length > 0 && (
                        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                            {answer.voters.map((voter) => {
                                const inBatch = batch.some((entry) => entry.voterNo === voter.voterNo);

                                return (
                                    <li key={voter.voterNo} className="space-y-2 p-3">
                                        <p className="font-semibold text-slate-950">{voter.name}</p>
                                        <p className="text-sm text-slate-700">
                                            {voter.serial && <>{copy.find.serial} {digits(voter.serial)} · </>}{copy.find.voterNo} {digits(voter.voterNo)} · {voter.centre}
                                        </p>
                                        {inBatch ? (
                                            <p className="inline-flex min-h-11 items-center font-semibold text-green-800">✓ {copy.find.added}</p>
                                        ) : (
                                            <button type="button" className={secondaryButton} disabled={batch.length >= LIMITS.batch} onClick={() => setBatch((current) => addToBatch(current, voter))}>{copy.find.add}</button>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    {answer.kind === 'found' && answer.more && <Message tone="info">{copy.find.more}</Message>}
                    {batch.length >= LIMITS.batch && <Message tone="info">{copy.find.batchFull}</Message>}
                </div>
            </Card>

            <Card id="batch-title" title={copy.batch.title}>
                {batch.length === 0 ? <p className="text-slate-800">{copy.batch.empty}</p> : (
                    <>
                        <p className="font-semibold text-slate-900">{number.format(batch.length)} {copy.batch.count}</p>
                        <ul className="max-h-72 divide-y divide-slate-200 overflow-y-auto rounded-xl border border-slate-200">
                            {batch.map((voter) => (
                                <li key={voter.voterNo} className="flex items-center justify-between gap-3 p-3">
                                    <span className="min-w-0 wrap-anywhere font-medium text-slate-900">{voter.name}</span>
                                    <button type="button" className={secondaryButton} onClick={() => setBatch((current) => current.filter((entry) => entry.voterNo !== voter.voterNo))}>{copy.batch.remove}</button>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
                <fieldset className="space-y-2">
                    <legend className="font-semibold text-slate-900">{copy.batch.language}</legend>
                    <div className="flex flex-wrap gap-3">
                        {(['bn', 'en'] as const).map((option) => (
                            <label key={option} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-slate-300 px-3 has-[:checked]:border-blue-700 has-[:checked]:bg-blue-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue-700">
                                <input type="radio" name="slip-lang" className="size-5" checked={lang === option} onChange={() => setLang(option)} />
                                {copy.batch[option]}
                            </label>
                        ))}
                    </div>
                </fieldset>
                <fieldset className="space-y-2">
                    <legend className="font-semibold text-slate-900">{copy.batch.perSheet}</legend>
                    <div className="flex flex-wrap gap-3">
                        {PER_SHEET_CHOICES.map((option) => (
                            <label key={option} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-slate-300 px-3 has-[:checked]:border-blue-700 has-[:checked]:bg-blue-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue-700">
                                <input type="radio" name="slip-per-sheet" className="size-5" checked={perSheet === option} onChange={() => setPerSheet(option)} />
                                {digits(String(option))}{copy.batch.perSheetUnit}
                            </label>
                        ))}
                    </div>
                </fieldset>
                <div className="max-w-xs space-y-1.5">
                    <label htmlFor="slip-date" className="block font-semibold text-slate-900">{copy.batch.date}</label>
                    <input id="slip-date" type="date" className={control} value={date} aria-describedby="slip-date-hint" onChange={(event) => setDate(event.currentTarget.value)} />
                    <p id="slip-date-hint" className="text-sm text-slate-600">{copy.batch.dateHint}</p>
                </div>
                <p className="text-sm text-slate-600">{copy.batch.sheets}</p>
                <p className="text-sm text-slate-600">{copy.batch.deleteAfter}</p>
                {result && <Message tone={result.problem ? 'problem' : 'info'}>{result.text}</Message>}
                <div className="flex flex-wrap gap-3">
                    <button type="button" className={primaryButton} disabled={batch.length === 0 || making} onClick={() => void make()}>{making ? copy.batch.making : copy.batch.make}</button>
                    <button type="button" className={secondaryButton} disabled={batch.length === 0 || making} onClick={() => setBatch([])}>{copy.batch.clear}</button>
                </div>
            </Card>

            <div className="lg:col-span-2">
                <Card id="area-title" title={copy.area.title}>
                    <p className="text-sm text-slate-700">{copy.area.help}</p>
                    <div className="max-w-xl space-y-1.5">
                        <label htmlFor="area-place" className="block font-semibold text-slate-900">{copy.area.place}</label>
                        <select id="area-place" className={control} value={placeAt} onChange={(event) => { setPlaceAt(event.currentTarget.value); setAreaResult(null); }}>
                            <option value="">{copy.area.choose}</option>
                            {places.map((entry, index) => (
                                <option key={index} value={index}>{(entry.area === '' ? copy.area.noArea : entry.area) + ' · ' + entry.centre + ' (' + number.format(entry.count) + ' ' + copy.area.people + ')'}</option>
                            ))}
                        </select>
                    </div>
                    {place && (
                        <div className="space-y-3">
                            <p className="font-semibold text-slate-900">{number.format(parts.reduce((total, part) => total + part.length, 0))} {copy.area.people} · {number.format(parts.length)} {copy.area.parts}</p>
                            <div className="flex flex-wrap gap-3">
                                {parts.map((part, index) => (
                                    <button key={index} type="button" className={secondaryButton} disabled={making} onClick={() => void makePart(index)}>
                                        {making ? copy.area.making : copy.area.part + ' ' + number.format(index + 1) + ' · ' + number.format(part.length) + ' ' + copy.area.slips}
                                    </button>
                                ))}
                            </div>
                            <p className="text-sm text-slate-600">{copy.batch.deleteAfter}</p>
                        </div>
                    )}
                    {areaResult && <Message tone={areaResult.problem ? 'problem' : 'info'}>{areaResult.text}</Message>}
                </Card>
            </div>
        </div>
    );
}
