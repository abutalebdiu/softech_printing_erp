import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import FilePicker from '../layouts/FilePicker';
import { Button, Card, fieldControl, Notice } from '../layouts/ui';
import { downloadPhoto } from '../photo/exports';
import { readCommissionList } from './commission';
import type { SlipCopy } from './copy';
import {
    areasOf, checkRows, daysUntil, decodeText, EXTRA_FIELDS, FIELDS, isSpreadsheet, latestExpiry, LIMITS, looksGarbled, readPdfRows, readTable,
    REQUIRED, sampleCsv, withCentres, type Field, type Ignored, type Mapping, type Table, type Voter,
} from './model';
import { PdfReadError, readPdf } from './pdfRead';
import { send } from './send';
import { seal, type VaultMeta, type VaultStore } from './vault';

const problemText = 'mt-1 text-sm font-medium text-danger';
const fold = 'rounded-control border border-line';
const foldTitle = 'min-h-11 cursor-pointer px-3 py-2.5 font-semibold text-ink';

/**
 * Takes a list file, shows what was read for a person to check, and keeps it encrypted on this computer. The file is
 * read in this browser. The server is told only how many rows are kept and until when.
 */
export default function LoadList({ copy, locale, store, validTo, retentionDays, today, datasetUrl, onKept }: {
    copy: SlipCopy; locale: 'bn' | 'en'; store: VaultStore; validTo: string | null; retentionDays: number | null; today: string; datasetUrl: string;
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
    const latest = latestExpiry(today, validTo ?? today, retentionDays ?? 0);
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
        // The centre is asked for above the passphrase, so it is where the person is taken first.
        if (first) return void document.getElementById(found.centres ? 'centre-0' : 'load-' + first)?.focus();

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
        <Card title={text.title}>
            <form onSubmit={submit} className="space-y-5" noValidate>
                <div className="space-y-2 rounded-card border-2 border-dashed border-line p-4">
                    <label htmlFor="load-file" className="block font-semibold text-ink">{text.file}</label>
                    <FilePicker id="load-file" inputRef={fileInput} multiple names={chosenNames} accept=".csv,.tsv,.txt,.pdf,.xlsx,.xls,text/csv,text/plain,application/pdf" describedBy="load-file-hint"
                        onChange={(event) => {
                            setChosenNames([...(event.currentTarget.files ?? [])].map((file) => file.name));
                            void pick(event.currentTarget.files);
                        }} />
                    <p id="load-file-hint" className="text-sm text-muted">{text.fileHint}</p>
                    {fileProblem && <p role="alert" className={problemText}>{fileProblem}</p>}
                    {reading && (
                        <div className="flex flex-wrap items-center gap-3 text-sm text-ink">
                            <p role="status" className="font-medium">{text.reading}</p>
                            {reading.files > 1 && <p aria-hidden="true">{text.readingFile} {number.format(reading.file)} / {number.format(reading.files)}</p>}
                            {reading.pages > 0 && <p aria-hidden="true">{text.readingPage} {number.format(reading.page)} / {number.format(reading.pages)}</p>}
                            <Button variant="secondary" onClick={stopReading}>{text.stopReading}</Button>
                        </div>
                    )}
                </div>

                <div>
                    <label className="flex min-h-11 cursor-pointer items-start gap-3 font-medium text-ink">
                        <input id="load-extra" type="checkbox" className="mt-1 size-5 shrink-0" checked={keepExtra} aria-describedby="load-extra-hint" onChange={(event) => changeKeepExtra(event.currentTarget.checked)} />
                        {text.keepExtra}
                    </label>
                    <p id="load-extra-hint" className="text-sm text-muted">{text.keepExtraHint}</p>
                </div>

                <details className={fold}>
                    <summary className={foldTitle}>{text.otherTitle}</summary>
                    <div className="space-y-2 border-t border-line p-3 text-sm text-muted">
                        <p>{text.otherHint}</p>
                        <p>{text.sampleHint}</p>
                        <Button variant="secondary" onClick={sample}>{text.sample}</Button>
                    </div>
                </details>

                {view && checked && (
                    <>
                        <div id="load-columns" tabIndex={-1} className="space-y-2" aria-live="polite">
                            <p className="text-lg font-bold text-ink">
                                {commission && commission.files > 1 && number.format(commission.files) + text.filesRead + ' · '}{fromPdf && number.format(pages) + ' ' + text.pdfPages + ' · '}{text.summary}: {number.format(checked.rowsRead)} · {text.kept}: {number.format(checked.voters.length)} · {text.skipped}: {number.format(checked.rowsRead - checked.voters.length)}
                            </p>
                            {checked.tooMany && <Notice tone="error">{text.tooMany}</Notice>}
                            {!checked.tooMany && checked.voters.length === 0 && <Notice tone="error">{text.nothingKept}</Notice>}
                            {problems.columns && <Notice tone="error">{problems.columns}</Notice>}
                            {checked.blanked > 0 && <Notice tone="neutral">{number.format(checked.blanked)} {text.blanked}</Notice>}
                            {commission && commission.unread > 0 && <Notice tone="error">{number.format(commission.unread)} {text.commissionUnread}</Notice>}
                            {checked.issues.length > 0 && (
                                <details className={fold}>
                                    <summary className={foldTitle}>{text.issueTitle}</summary>
                                    <div className="border-t border-line p-3">
                                        <ul className="space-y-1 text-sm text-ink">
                                            {(Object.keys(checked.counts) as (keyof typeof checked.counts)[]).filter((code) => checked.counts[code] > 0).map((code) => (
                                                <li key={code} className="font-medium">{text.issues[code]}: {number.format(checked.counts[code])}</li>
                                            ))}
                                        </ul>
                                        <ul className="mt-2 space-y-0.5 text-sm text-muted">
                                            {checked.issues.map((issue, index) => <li key={index}>{fromPdf ? text.row : text.line} {number.format(issue.line)}: {text.issues[issue.code]}</li>)}
                                        </ul>
                                    </div>
                                </details>
                            )}
                            {ignored && ignored.rowLike > 0 && <Notice tone="error">{number.format(ignored.rowLike)} {text.rowLike}</Notice>}
                            {ignored && ignored.count > 0 && (
                                <details className={fold} open={ignored.rowLike > 0}>
                                    <summary className={foldTitle}>{text.ignoredTitle}: {number.format(ignored.count)} {text.ignoredLines}</summary>
                                    <div className="border-t border-line p-3">
                                        <p className="text-sm text-muted">{text.ignoredHelp}</p>
                                        <ul className="mt-2 space-y-0.5 text-sm text-ink">
                                            {ignored.samples.map((line, index) => <li key={index}>{line}</li>)}
                                        </ul>
                                    </div>
                                </details>
                            )}
                        </div>

                        <fieldset className="min-w-0 space-y-3">
                            <legend className="font-semibold text-ink">{commission ? text.centresTitle : text.columns}</legend>
                            {commission ? (
                                <>
                                    <div className="grid gap-3 sm:grid-cols-2">
                                        {areas.map((area, index) => (
                                            <div key={area} className="min-w-0">
                                                <label htmlFor={'centre-' + index} className="block font-medium text-ink wrap-anywhere">{text.centreFor}: {area === '' ? text.noArea : area}</label>
                                                <input id={'centre-' + index} type="text" maxLength={LIMITS.centre} className={fieldControl} value={centreFor[area] ?? ''} aria-describedby="centres-hint"
                                                    aria-invalid={problems.centres !== undefined && (centreFor[area] ?? '').trim() === ''} onChange={(event) => {
                                                        const typed = event.currentTarget.value;
                                                        setCentreFor((current) => ({ ...current, [area]: typed }));
                                                    }} />
                                            </div>
                                        ))}
                                    </div>
                                    <p id="centres-hint" className="text-sm text-muted">{text.centresHint}</p>
                                    {problems.centres && <p role="alert" className={problemText}>{problems.centres}</p>}
                                </>
                            ) : (
                                <>
                                    <div className="grid gap-3 sm:grid-cols-2">
                                        {FIELDS.filter((field) => keepExtra || !(EXTRA_FIELDS as readonly Field[]).includes(field)).map((field: Field) => (
                                            <div key={field} className="min-w-0">
                                                <label htmlFor={'map-' + field} className="block font-medium text-ink">{text.fields[field]}</label>
                                                <select id={'map-' + field} className={fieldControl} value={mapping[field] ?? ''}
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
                                                        <label htmlFor={'fixed-' + field} className="mt-2 block text-sm font-medium text-ink">{text.fixed}</label>
                                                        <input id={'fixed-' + field} type="text" maxLength={field === 'centre' ? LIMITS.centre : LIMITS.area} className={fieldControl} value={fixed[field]}
                                                            aria-describedby="fixed-hint" onChange={(event) => {
                                                                const typed = event.currentTarget.value;
                                                                setFixed((current) => ({ ...current, [field]: typed }));
                                                            }} />
                                                    </>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                    {(mapping.centre === undefined || mapping.area === undefined) && <p id="fixed-hint" className="text-sm text-muted">{text.fixedHint}</p>}
                                </>
                            )}
                        </fieldset>

                        {(view.header === null || fromPdf) && (
                            <div className="min-w-0 space-y-2">
                                {commission && <Notice tone="neutral">{view.columns > 5 ? text.commissionNoteExtra : text.commissionNote}</Notice>}
                                {fromPdf && <Notice tone="neutral">{text.pdfCheck}</Notice>}
                                <p className="text-sm font-medium text-ink">{text.sampleRows}</p>
                                <div className="overflow-x-auto"><table className="min-w-full border-collapse text-sm">
                                    <thead><tr>{Array.from({ length: view.columns }, (_, index) => <th key={index} scope="col" className="border border-line px-2 py-1 text-start">{columnName(index)}</th>)}</tr></thead>
                                    <tbody>{view.rows.slice(0, fromPdf ? 3 : 2).map((row, at) => <tr key={at}>{Array.from({ length: view.columns }, (_, index) => <td key={index} className="border border-line px-2 py-1">{row[index]}</td>)}</tr>)}</tbody>
                                </table></div>
                            </div>
                        )}

                        <section aria-labelledby="keep-title" className="min-w-0 space-y-4 border-t-2 border-dashed border-line pt-4">
                            <h3 id="keep-title" className="text-lg font-bold text-ink">{text.keepTitle}</h3>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div>
                                    <label htmlFor="load-passphrase" className="block font-semibold text-ink">{text.pass}</label>
                                    <input id="load-passphrase" type="password" autoComplete="new-password" className={fieldControl} value={passphrase} aria-invalid={!!problems.passphrase}
                                        aria-describedby="load-pass-hint" onChange={(event) => setPassphrase(event.currentTarget.value)} />
                                    <p id="load-pass-hint" className="mt-1 text-sm text-muted">{text.passHint}</p>
                                    {problems.passphrase && <p role="alert" className={problemText}>{problems.passphrase}</p>}
                                </div>
                                <div>
                                    <label htmlFor="load-again" className="block font-semibold text-ink">{text.passAgain}</label>
                                    <input id="load-again" type="password" autoComplete="new-password" className={fieldControl} value={again} aria-invalid={!!problems.again}
                                        onChange={(event) => setAgain(event.currentTarget.value)} />
                                    {problems.again && <p role="alert" className={problemText}>{problems.again}</p>}
                                </div>
                            </div>

                            <div className="max-w-sm">
                                <label htmlFor="load-until" className="block font-semibold text-ink">{text.until}</label>
                                <input id="load-until" type="date" required min={today} max={latest} className={fieldControl} value={until} aria-invalid={!!problems.until}
                                    aria-describedby="load-until-hint" onChange={(event) => setUntil(event.currentTarget.value)} />
                                <p id="load-until-hint" className="mt-1 text-sm text-muted">{text.untilHint} {text.untilRange} {daysUntil(latest, today) >= 0 && new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeZone: 'Asia/Dhaka' }).format(new Date(latest + 'T12:00:00+06:00'))}</p>
                                {problems.until && <p role="alert" className={problemText}>{problems.until}</p>}
                            </div>

                            <div>
                                <label className="flex min-h-11 items-start gap-3 font-medium text-ink">
                                    <input id="load-agree" type="checkbox" className="mt-1 size-5 shrink-0" checked={agree} aria-invalid={!!problems.agree} onChange={(event) => setAgree(event.currentTarget.checked)} />
                                    {text.agree}
                                </label>
                                {problems.agree && <p role="alert" className={problemText}>{problems.agree}</p>}
                            </div>

                            <Button type="submit" variant="accent" disabled={working}>{working ? text.working : text.submit}</Button>
                        </section>
                    </>
                )}
            </form>
        </Card>
    );
}
