import { router, usePage } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { type SharedProps } from '../layouts/AccountLayout';
import ToolFrame from '../layouts/ToolFrame';
import { downloadPhoto } from '../photo/exports';
import { slipCopy, type SlipCopy } from '../voterslip/copy';
import CandidatePanel, { CandidateSlip, type SlipKind } from '../voterslip/CandidatePanel';
import { emptyCandidate, previewVoter, readCandidate, slipsPerPage, type Candidate } from '../voterslip/candidate';
import { candidatePdf } from '../voterslip/candidatePdf';
import {
    addToBatch, areasOf, centres, checkRows, cleanText, daysUntil, decodeText, EXTRA_FIELDS, FIELDS, isSpreadsheet, latestExpiry, LAYOUTS, LIMITS, lookup, looksGarbled, partsOf,
    PER_SHEET_CHOICES, readPdfRows, readTable, REQUIRED, sampleCsv, sampleVoters, slipContent, toBanglaDigits, toLatinDigits, votersAt, withCentres,
    type Field, type Ignored, type Mapping, type PerSheet, type Printer, type SlipContent, type SlipLang, type Table, type Voter,
} from '../voterslip/model';
import { batchPdf } from '../voterslip/pdf';
import { drawSlip, loadSlipFonts } from '../voterslip/slip';
import { readCommissionList } from '../voterslip/commission';
import { PdfReadError, readPdf } from '../voterslip/pdfRead';
import { browserStore, destroy, isExpired, open, readMeta, seal, VaultError, type VaultMeta, type VaultStore } from '../voterslip/vault';
import { askConfirm } from '../layouts/confirm';
import FilePicker from '../layouts/FilePicker';
import PageTitle from '../layouts/PageTitle';

type State = 'active' | 'scheduled' | 'expired' | 'revoked';
type Authorization = {
    state: State; reference: string | null; authority: string | null; election: string | null; scope: string | null;
    valid_from: string | null; valid_to: string | null; retention_days: number | null;
};
type Shop = { id: number; name_bn: string; name_en: string | null; address_bn: string | null; address_en: string | null };
type Props = {
    shop: Shop;
    authorization: Authorization;
    allowed: boolean;
    planRunning: boolean;
    batches: { units: number; at: string }[];
    today: string;
    limits: { batch: number; rows: number };
    printedUrl: string;
    datasetUrl: string;
};
type Phase = 'checking' | 'none' | 'locked' | 'open' | 'unsupported';
type WipeReason = 'manual' | 'expired' | 'authorization_ended';

const IDLE_MS = 10 * 60 * 1000;
const control = 'block min-h-11 w-full rounded-lg border border-field bg-white px-3 py-2 text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700';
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

/** What became of a message to the server: `refused` when it says no, which is not the same as not reaching it. */
type Unsent = { refused: boolean; message: string | null };

/** Sends a count or a date to the server, and gives null when it was accepted. Never a voter. */
function send(url: string, data: Record<string, string | number>): Promise<Unsent | null> {
    return new Promise((resolve) => {
        router.post(url, data, {
            preserveScroll: true, preserveState: true, only: ['batches'],
            onSuccess: () => resolve(null),
            onError: (errors) => resolve({ refused: true, message: Object.values(errors)[0] ?? null }),
            // The page says what happened in its own words, so the framework's error window is not shown.
            onHttpException: (response) => {
                resolve({ refused: response.status === 403 || response.status === 409, message: null });

                return false;
            },
            onNetworkError: () => {
                resolve({ refused: false, message: null });

                return false;
            },
            onFinish: () => resolve({ refused: false, message: null }),
        });
    });
}

export default function VoterSlips({ shop, authorization, allowed, planRunning, batches, today, printedUrl, datasetUrl }: Props) {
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
    // The candidate is kept here, above the list, so locking the list does not lose what was typed and uploaded.
    const candidateKey = 'voter-slip-candidate-' + shop.id;
    const [kind, setKind] = useState<SlipKind>('plain');
    const [approved, setApproved] = useState(false);
    const [candidate, setCandidate] = useState<Candidate>(() => readCandidate(stored(candidateKey), locale));
    const [candidateSaved, setCandidateSaved] = useState(true);
    const changeCandidate = (change: Partial<Candidate>) => {
        setCandidate((current) => ({ ...current, ...change }));
        // Another name is another candidate, whose approval has not been given yet.
        if (change.name !== undefined && change.name !== candidate.name) setApproved(false);
    };

    useEffect(() => {
        try {
            window.localStorage.setItem(candidateKey, JSON.stringify(candidate));
            setCandidateSaved(true);
        } catch {
            setCandidateSaved(false);
        }
    }, [candidate, candidateKey]);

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
        setCandidate(emptyCandidate(locale));
        setApproved(false);
        setKind('plain');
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
        <ToolFrame title={copy.title} homeLabel={copy.workspace} width="max-w-5xl" className="space-y-5">
            <div>
                <PageTitle>{copy.title}</PageTitle>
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
                                onClick={() => void askConfirm(copy.local.wipeConfirm, { danger: true }).then((yes) => yes && wipe('manual', meta))}>{busy ? copy.local.wiping : copy.local.wipe}</button>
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
                <Desk copy={copy} locale={locale} shop={shop} voters={voters} election={authorization.election ?? ''} today={today} printedUrl={printedUrl}
                    kind={kind} onKind={setKind} candidate={candidate} onCandidate={changeCandidate} approved={approved} onApproved={setApproved} saved={candidateSaved} />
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
        </ToolFrame>
    );
}

function stored(key: string): string | null {
    try {
        return window.localStorage.getItem(key);
    } catch {
        return null;
    }
}

/** One slip on screen, drawn by the same code as the PDF, so it is what comes out of the printer. */
function SlipPreview({ content, perSheet }: { content: SlipContent; perSheet: PerSheet }) {
    const canvas = useRef<HTMLCanvasElement>(null);
    // Compared as text, so typing in the search box does not draw the slip again.
    const words = JSON.stringify(content);

    useEffect(() => {
        let current = true;
        void loadSlipFonts().then(() => {
            if (current && canvas.current) drawSlip(canvas.current, JSON.parse(words) as SlipContent, perSheet);
        });

        return () => {
            current = false;
        };
    }, [words, perSheet]);

    const spoken = [content.heading, content.subheading, ...content.rows.map((row) => row.label + ' ' + row.value), content.note, ...content.printer];

    return (
        <canvas ref={canvas} id="slip-preview" role="img" aria-label={spoken.filter((line) => line !== '').join('\n')}
            className="block h-auto w-full border border-slate-300 bg-white" style={{ maxWidth: LAYOUTS[perSheet].width + 'mm' }} />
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
    const [chosenNames, setChosenNames] = useState<string[]>([]);
    const [keepExtra, setKeepExtra] = useState(true);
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
        return {
            header: [...(table.header ?? []), text.columnNames.centre], rows: withCentres(table.rows, 3, centreFor),
            mapping: { ...table.mapping, centre: table.columns }, columns: table.columns + 1,
        };
    }, [table, commission, centreFor, text]);
    // Without the tick, a father, mother or address column of the file is not read into the list.
    const activeMapping = useMemo<Mapping>(() => {
        const chosen = { ...(commission && view ? view.mapping : mapping) };
        if (!keepExtra) EXTRA_FIELDS.forEach((field) => delete chosen[field]);

        return chosen;
    }, [commission, view, mapping, keepExtra]);
    const checked = useMemo(() => (view ? checkRows(view.rows, activeMapping, fromPdf ? 1 : view.header ? 2 : 1, fixed) : null), [view, activeMapping, fromPdf, fixed]);
    const columnName = (index: number) => (view?.header?.[index] ? view.header[index] : text.column + ' ' + number.format(index + 1));

    useEffect(() => () => {
        readId.current++;
    }, []);

    /** Shows why a file was not taken. The chosen file is forgotten, so choosing the same file again starts a new reading. */
    function refuse(message: string) {
        setReading(null);
        setFileProblem(message);
        setChosenNames([]);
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
        const extra = rows[0]?.length === 7;
        const found: Table = {
            header: [names.serial, names.name, names.voterNo, names.area, ...(extra ? [names.father, names.mother, names.address] : [])], rows,
            mapping: { serial: 0, name: 1, voterNo: 2, area: 3, ...(extra ? { father: 4, mother: 5, address: 6 } : {}) }, columns: extra ? 7 : 4,
        };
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
            const listed = readCommissionList(result.layout, keepExtra);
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
            const listed = readCommissionList(result.layout, keepExtra);
            if (!listed || listed.rows.length === 0) return refuse(file.name + ': ' + text.notCommission);
            for (const row of listed.rows) rows.push(row);
            unread += listed.unread;
            total += result.pages;
            if (rows.length > LIMITS.rows) return refuse(text.tooMany);
        }
        setReading(null);
        takeCommission(rows, unread, files.length, total);
    }

    /** A list already read holds what was asked for then, so it is read again after the tick changes. */
    function changeKeepExtra(keep: boolean) {
        setKeepExtra(keep);
        if (!table && !reading) return;
        readId.current++;
        setTable(null);
        setIgnored(null);
        setCommission(null);
        setReading(null);
        setFileProblem(null);
        setChosenNames([]);
        if (fileInput.current) fileInput.current.value = '';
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
        let bytes: Uint8Array;
        try {
            bytes = new Uint8Array(await file.arrayBuffer());
        } catch {
            return refuse(text.unreadable);
        }
        if (readId.current !== id) return;
        if (isSpreadsheet(bytes)) return refuse(text.spreadsheet);
        const read = readTable(decodeText(bytes));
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
        const unsent = await send(datasetUrl, { event: 'imported', rows: checked.voters.length, expires_on: until });
        if (unsent !== null) {
            setProblems({ until: unsent.message ?? (unsent.refused ? text.refused : text.failed) });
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
                <div>
                    <label className="flex min-h-11 cursor-pointer items-start gap-3 font-medium text-slate-900">
                        <input id="load-extra" type="checkbox" className="mt-1 size-5 shrink-0" checked={keepExtra} aria-describedby="load-extra-hint" onChange={(event) => changeKeepExtra(event.currentTarget.checked)} />
                        {text.keepExtra}
                    </label>
                    <p id="load-extra-hint" className="text-sm text-slate-600">{text.keepExtraHint}</p>
                </div>

                <div className="space-y-1.5">
                    <label htmlFor="load-file" className="block font-semibold text-slate-900">{text.file}</label>
                    <FilePicker id="load-file" inputRef={fileInput} multiple names={chosenNames} accept=".csv,.tsv,.txt,.pdf,.xlsx,.xls,text/csv,text/plain,application/pdf" describedBy="load-file-hint"
                        onChange={(event) => {
                            setChosenNames([...(event.currentTarget.files ?? [])].map((file) => file.name));
                            void pick(event.currentTarget.files);
                        }} />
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
                                        {FIELDS.filter((field) => keepExtra || !(EXTRA_FIELDS as readonly Field[]).includes(field)).map((field: Field) => (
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
                                    {commission && <Message tone="info">{view.columns > 5 ? text.commissionNoteExtra : text.commissionNote}</Message>}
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
                            {checked.blanked > 0 && <Message tone="info">{number.format(checked.blanked)} {text.blanked}</Message>}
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

function Desk({ copy, locale, shop, voters, election, today, printedUrl, kind, onKind, candidate, onCandidate, approved, onApproved, saved }: {
    copy: SlipCopy; locale: 'bn' | 'en'; shop: Shop; voters: Voter[]; election: string; today: string; printedUrl: string;
    kind: SlipKind; onKind: (kind: SlipKind) => void; candidate: Candidate; onCandidate: (change: Partial<Candidate>) => void;
    approved: boolean; onApproved: (approved: boolean) => void; saved: boolean;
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
    // The printer's line starts as the shop's own name and address, in the slip's language, until something else is typed.
    const [printerOn, setPrinterOn] = useState(true);
    const [typedName, setTypedName] = useState<string | null>(null);
    const [typedAddress, setTypedAddress] = useState<string | null>(null);
    const [copies, setCopies] = useState('');
    const [printDate, setPrintDate] = useState(today);
    const printerName = typedName ?? (lang === 'en' ? shop.name_en ?? shop.name_bn : shop.name_bn);
    const printerAddress = typedAddress ?? (lang === 'en' ? shop.address_en : shop.address_bn) ?? '';
    const nameMissing = printerOn && cleanText(printerName) === '';
    const forCandidate = kind === 'candidate';
    // A candidate's slips need the candidate's name and their written approval.
    const candidateMissing = forCandidate && (cleanText(candidate.name) === '' || !approved);
    const blocked = nameMissing || candidateMissing;
    const hasExtra = useMemo(() => voters.some((voter) => voter.father || voter.mother || voter.address), [voters]);

    /** The printer's line for a job of `total` slips, or none when it is switched off. */
    function printerFor(total: number): Printer | null {
        const typed = Number(toLatinDigits(copies));

        return printerOn ? { name: printerName, address: printerAddress, quantity: typed > 0 ? typed : total, date: printDate || today } : null;
    }

    /**
     * Makes one PDF and has it counted. When the server says no (the authorization or plan stopped while the page was
     * open) the file is not handed over. When the server cannot be reached it is, and the person is told.
     */
    async function printSlips(list: Voter[], total: number, fileName: string, done: string): Promise<{ text: string; problem: boolean; saved: boolean }> {
        const pdf = forCandidate
            ? await candidatePdf(list, lang, date, candidate, printerFor(total))
            : await batchPdf(list, lang, election, date, perSheet, printerFor(total));
        const unsent = await send(printedUrl, {
            batch: crypto.randomUUID(), count: list.length,
            ...(forCandidate ? { candidate: cleanText(candidate.name), candidate_approved: 1 } : {}),
        });
        if (unsent?.refused) return { text: unsent.message ?? copy.batch.refused, problem: true, saved: false };
        downloadPhoto(pdf, fileName);

        return { text: unsent === null ? done : copy.batch.notCounted, problem: unsent !== null, saved: true };
    }

    async function make() {
        if (batch.length === 0 || making || blocked) return;
        setMaking(true);
        setResult(null);
        try {
            const made = await printSlips(batch, batch.length, 'voter-slips-' + today + '-' + batch.length + '.pdf', copy.batch.done);
            if (made.saved) setBatch([]);
            setResult(made);
        } catch {
            setResult({ text: copy.batch.failed, problem: true });
        } finally {
            setMaking(false);
        }
    }

    /** The slips of one place, one part at a time (at most 500 to a PDF). Each PDF is counted like any other batch. */
    async function makePart(index: number) {
        const part = parts[index];
        if (!part || making || blocked) return;
        setMaking(true);
        setAreaResult(null);
        try {
            // The number on the printer's line is the whole place, not one part of it.
            const total = parts.reduce((sum, slips) => sum + slips.length, 0);
            setAreaResult(await printSlips(part, total, 'voter-slips-' + today + '-area-' + (index + 1) + 'of' + parts.length + '.pdf', copy.area.done));
        } catch {
            setAreaResult({ text: copy.batch.failed, problem: true });
        } finally {
            setMaking(false);
        }
    }

    return (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="min-w-0 lg:col-span-2">
                <Card id="kind-title" title={copy.candidate.title}>
                    <CandidatePanel copy={copy} lang={lang} kind={kind} onKind={onKind} candidate={candidate} onChange={onCandidate} approved={approved} onApproved={onApproved}
                        voter={batch[0] ?? previewVoter(lang)} date={date} printer={printerFor(batch.length || slipsPerPage(candidate.design))} hasExtra={hasExtra} saved={saved} number={number} />
                </Card>
            </div>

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
                {!forCandidate && <fieldset className="space-y-2">
                    <legend className="font-semibold text-slate-900">{copy.batch.perSheet}</legend>
                    <div className="flex flex-wrap gap-3">
                        {PER_SHEET_CHOICES.map((option) => (
                            <label key={option} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-slate-300 px-3 has-[:checked]:border-blue-700 has-[:checked]:bg-blue-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue-700">
                                <input type="radio" name="slip-per-sheet" className="size-5" checked={perSheet === option} onChange={() => setPerSheet(option)} />
                                {digits(String(option))}{copy.batch.perSheetUnit}
                            </label>
                        ))}
                    </div>
                    <p className="text-sm text-slate-700">{copy.batch.size}: {digits(String(LAYOUTS[perSheet].width))} × {digits(String(LAYOUTS[perSheet].height))} {copy.batch.mm}</p>
                </fieldset>}
                {!forCandidate && <div>
                    <p className="font-semibold text-slate-900">{copy.batch.election}</p>
                    <p className="text-slate-800 wrap-anywhere">{election}</p>
                </div>}
                <div className="max-w-xs space-y-1.5">
                    <label htmlFor="slip-date" className="block font-semibold text-slate-900">{copy.batch.date}</label>
                    <input id="slip-date" type="date" className={control} value={date} aria-describedby="slip-date-hint" onChange={(event) => setDate(event.currentTarget.value)} />
                    <p id="slip-date-hint" className="text-sm text-slate-600">{copy.batch.dateHint}</p>
                </div>
                <fieldset className="min-w-0 space-y-3">
                    <legend className="font-semibold text-slate-900">{copy.batch.printerTitle}</legend>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium text-slate-900">
                        <input type="checkbox" className="size-5 shrink-0" checked={printerOn} aria-describedby="printer-hint" onChange={(event) => setPrinterOn(event.currentTarget.checked)} />
                        {copy.batch.printerOn}
                    </label>
                    <p id="printer-hint" className="text-sm text-slate-600">{copy.batch.printerHint}</p>
                    {printerOn ? (
                        <div className="space-y-3">
                            <div className="space-y-1.5">
                                <label htmlFor="printer-name" className="block font-medium text-slate-900">{copy.batch.printerName}</label>
                                <input id="printer-name" type="text" maxLength={LIMITS.printerName} className={control} value={printerName} aria-invalid={nameMissing}
                                    aria-describedby={nameMissing ? 'printer-name-problem' : undefined} onChange={(event) => setTypedName(event.currentTarget.value)} />
                                {nameMissing && <p id="printer-name-problem" role="alert" className="text-sm font-medium text-red-800">{copy.batch.printerNameNeeded}</p>}
                            </div>
                            <div className="space-y-1.5">
                                <label htmlFor="printer-address" className="block font-medium text-slate-900">{copy.batch.printerAddress}</label>
                                <input id="printer-address" type="text" maxLength={LIMITS.printerAddress} className={control} value={printerAddress}
                                    aria-describedby="printer-address-hint" onChange={(event) => setTypedAddress(event.currentTarget.value)} />
                                <p id="printer-address-hint" className="text-sm text-amber-800">{cleanText(printerAddress) === '' ? copy.batch.printerNoAddress : ''}</p>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="min-w-0 space-y-1.5">
                                    <label htmlFor="printer-copies" className="block font-medium text-slate-900">{copy.batch.printerQuantity}</label>
                                    <input id="printer-copies" type="text" inputMode="numeric" maxLength={6} className={control} value={copies} aria-describedby="printer-copies-hint"
                                        onChange={(event) => setCopies(event.currentTarget.value.replace(/[^0-9\u09e6-\u09ef]/g, ''))} />
                                </div>
                                <div className="min-w-0 space-y-1.5">
                                    <label htmlFor="printer-date" className="block font-medium text-slate-900">{copy.batch.printerDate}</label>
                                    <input id="printer-date" type="date" className={control} value={printDate} onChange={(event) => setPrintDate(event.currentTarget.value)} />
                                </div>
                            </div>
                            <p id="printer-copies-hint" className="text-sm text-slate-600">{copy.batch.printerQuantityHint}</p>
                        </div>
                    ) : (
                        <Message tone="problem">{copy.batch.printerOff}</Message>
                    )}
                </fieldset>
                <figure className="min-w-0 space-y-2">
                    <figcaption>
                        <span className="block font-semibold text-slate-900">{copy.batch.previewTitle}</span>
                        <span className="block text-sm text-slate-600">{batch.length > 0 ? copy.batch.previewFirst : forCandidate ? copy.candidate.previewSample : copy.batch.previewSample}</span>
                    </figcaption>
                    {forCandidate ? (
                        <CandidateSlip id="slip-preview" candidate={candidate} design={candidate.design} voter={batch[0] ?? previewVoter(lang)} lang={lang} date={date}
                            printer={printerFor(batch.length || slipsPerPage(candidate.design))} dpi={300} label={copy.batch.previewTitle} />
                    ) : (
                        <SlipPreview content={slipContent(batch[0] ?? sampleVoters(1)[0], lang, election, date, printerFor(batch.length || perSheet))} perSheet={perSheet} />
                    )}
                </figure>
                {!forCandidate && <p className="text-sm text-slate-600">{copy.batch.sheets}</p>}
                <p className="text-sm text-slate-600">{copy.batch.deleteAfter}</p>
                {result && <Message tone={result.problem ? 'problem' : 'info'}>{result.text}</Message>}
                {candidateMissing && <Message tone="problem">{copy.candidate.approvalNeeded}</Message>}
                <div className="flex flex-wrap gap-3">
                    <button type="button" className={primaryButton} disabled={batch.length === 0 || making || blocked} onClick={() => void make()}>{making ? copy.batch.making : copy.batch.make}</button>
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
                                    <button key={index} type="button" className={secondaryButton} disabled={making || blocked} onClick={() => void makePart(index)}>
                                        {making ? copy.area.making : copy.area.part + ' ' + number.format(index + 1) + ' · ' + number.format(part.length) + ' ' + copy.area.slips}
                                    </button>
                                ))}
                            </div>
                            {nameMissing && <Message tone="problem">{copy.batch.printerNameNeeded}</Message>}
                            {candidateMissing && <Message tone="problem">{copy.candidate.approvalNeeded}</Message>}
                            <p className="text-sm text-slate-600">{copy.batch.deleteAfter}</p>
                        </div>
                    )}
                    {areaResult && <Message tone={areaResult.problem ? 'problem' : 'info'}>{areaResult.text}</Message>}
                </Card>
            </div>
        </div>
    );
}
