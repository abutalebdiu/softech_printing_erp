import { router, useHttp } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useDraftConfirmation } from '../layouts/chrome';
import FilePicker from '../layouts/FilePicker';
import { Button, Card, chipLink, Field, fieldControl, IconLabel, Notice, Select } from '../layouts/ui';
import { downloadPhoto } from '../photo/exports';
import { readCommissionList } from '../voterslip/commission';
import DetailsFields from '../voterslip/DetailsFields';
import {
    checkRows, decodeText, IMPORT_FIELDS, isSpreadsheet, LIMITS, looksGarbled, readPdfRows, readTable, sampleCsv,
    type Checked, type Field as VoterField, type Ignored, type IssueCode, type Mapping, type Table,
} from '../voterslip/model';
import { PdfReadError, readPdf } from '../voterslip/pdfRead';
import { FormFooter, useVoter, VoterPage } from '../voterslip/ui';

type Centre = { id: number; name: string };
type Props = { centres: Centre[]; limits: { voters: number; fileKb: number }; storeUrl: string; indexUrl: string; centreStoreUrl: string };

/** One file that was read and will become one list. */
type Draft = {
    key: number; file: File; table: Table; mapping: Mapping; commission: boolean; details: Record<string, string>;
    total: number | null; unread: number; ignored: Ignored | null;
};
type Progress = { page: number; pages: number; file: number; files: number };

/** The columns of the rows a Commission list is read into. */
const COMMISSION: Mapping = { serial: 0, name: 1, voterNo: 2, area: 3, father: 4, mother: 5, address: 6, birthDate: 7 };
const PREVIEW: VoterField[] = ['serial', 'name', 'voterNo', 'birthDate', 'father', 'mother', 'address'];
const MAX_TITLE = 160;

export default function VoterListNew({ centres, storeUrl, indexUrl, centreStoreUrl }: Props) {
    const { locale, copy, number, day } = useVoter();
    const words = copy.newList;
    const [kind, setKind] = useState<'pdf' | 'csv'>('pdf');
    const [title, setTitle] = useState('');
    const [titleTyped, setTitleTyped] = useState(false);
    const [note, setNote] = useState('');
    const [centre, setCentre] = useState('');
    const [known, setKnown] = useState(centres);
    const [newCentre, setNewCentre] = useState<string | null>(null);
    const [drafts, setDrafts] = useState<Draft[]>([]);
    const [names, setNames] = useState<string[]>([]);
    const [reading, setReading] = useState<Progress | null>(null);
    const [problem, setProblem] = useState<string | null>(null);
    const [saving, setSaving] = useState<{ done: number; total: number } | null>(null);
    const [saved, setSaved] = useState<string | null>(null);
    const readId = useRef(0);
    const input = useRef<HTMLInputElement>(null);
    const send = useHttp<Record<string, string>, { url: string }>({});
    const addCentre = useHttp<Record<string, string>, Centre>({});
    const checked = useMemo(() => drafts.map((draft) => checkRows(draft.table.rows, draft.mapping, draft.commission || draft.table.header === null ? 1 : 2)), [drafts]);
    const rows = checked.reduce((sum, result) => sum + result.voters.length, 0);

    useDraftConfirmation(drafts.length > 0 && saved === null && saving === null, copy.common.discard);

    useEffect(() => () => {
        readId.current++;
    }, []);

    // The saved list is opened only after the warning about unsaved work has been taken away.
    useEffect(() => {
        if (saved !== null) router.visit(saved);
    }, [saved]);

    /** The title a file suggests: the voter area and whether it is the men's or the women's list. */
    function suggested(draft: Draft): string {
        const { area, ward, gender } = draft.details;
        const base = area || (ward && copy.details.ward + ' ' + ward) || draft.file.name.replace(/\.[^.]+$/, '');

        return (gender ? `${base} (${gender})` : base).slice(0, MAX_TITLE);
    }

    function titles(): string[] {
        const typed = title.trim();
        if (drafts.length === 1) return [typed || suggested(drafts[0])];
        const all = drafts.map((draft, index) => (typed === '' ? suggested(draft) : `${typed} (${draft.details.gender || number(index + 1)})`));

        return all.map((name, index) => (all.indexOf(name) === index ? name : `${name} ${number(index + 1)}`).slice(0, MAX_TITLE));
    }

    function forget() {
        setDrafts([]);
        setNames([]);
        setProblem(null);
        setReading(null);
        if (!titleTyped) setTitle('');
        if (input.current) input.current.value = '';
    }

    function refuse(message: string) {
        forget();
        setProblem(message);
    }

    /** Reads one file into a draft, or gives what is wrong with it. */
    async function readFile(file: File, id: number, at: number, of: number): Promise<Draft | string> {
        if (file.size > LIMITS.file) return words.tooBig;
        if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
            let result: Awaited<ReturnType<typeof readPdf>>;
            try {
                result = await readPdf(file, (page, pages) => {
                    if (readId.current === id) setReading({ page, pages, file: at, files: of });
                }, () => readId.current !== id);
            } catch (error) {
                const code = error instanceof PdfReadError ? error.code : 'damaged';

                return code === 'password' ? words.password : code === 'noText' ? words.noText : code === 'stopped' ? words.stopped : words.damaged;
            }
            if (result.truncated) return words.truncated;
            const listed = readCommissionList(result.layout, true);
            if (listed) {
                if (listed.rows.length === 0) return words.empty;

                return {
                    key: at, file, table: { header: null, rows: listed.rows, mapping: COMMISSION, columns: 8 }, mapping: COMMISSION, commission: true,
                    details: { ...listed.details }, total: listed.total, unread: listed.unread, ignored: null,
                };
            }
            if (of > 1) return words.notCommission;
            if (looksGarbled(result.lines)) return words.garbled;
            const read = readPdfRows(result.lines);
            if (read.table.rows.length === 0) return result.pieces <= result.pages * 4 ? words.noText : words.empty;

            return { key: at, file, table: read.table, mapping: read.table.mapping, commission: false, details: {}, total: null, unread: 0, ignored: read.ignored };
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (isSpreadsheet(bytes)) return words.spreadsheet;
        const table = readTable(decodeText(bytes));
        if (table.rows.length === 0) return words.empty;
        if (looksGarbled(table.rows)) return words.garbled;

        return { key: at, file, table, mapping: table.mapping, commission: false, details: {}, total: null, unread: 0, ignored: null };
    }

    async function pick(chosen: FileList | null) {
        const files = chosen ? [...chosen] : [];
        const id = ++readId.current;
        setDrafts([]);
        setProblem(null);
        setReading(null);
        setNames(files.map((file) => file.name));
        if (!titleTyped) setTitle('');
        if (files.length === 0) return;
        if (files.length > LIMITS.files) return refuse(words.tooManyFiles);
        if (files.length > 1 && !files.every((file) => /\.pdf$/i.test(file.name) || file.type === 'application/pdf')) return refuse(words.onlyPdf);

        const read: Draft[] = [];
        for (const [index, file] of files.entries()) {
            setReading({ page: 0, pages: 0, file: index + 1, files: files.length });
            const draft = await readFile(file, id, index + 1, files.length);
            if (readId.current !== id) return;
            if (typeof draft === 'string') return refuse(files.length > 1 ? `${file.name}: ${draft}` : draft);
            if (draft.table.rows.length > LIMITS.rows) return refuse(words.tooMany);
            read.push(draft);
        }
        setReading(null);
        setDrafts(read);
        if (!titleTyped && read.length === 1) setTitle(suggested(read[0]));
    }

    async function saveCentre(event: FormEvent) {
        event.preventDefault();
        const name = (newCentre ?? '').trim();
        if (name === '') return;
        addCentre.transform(() => ({ name }));
        try {
            const added = await addCentre.post(centreStoreUrl, { onError: (errors) => setProblem(Object.values(errors)[0] ?? copy.common.failed) });
            if (!added) return;
            setKnown((all) => [...all, added]);
            setCentre(String(added.id));
            setNewCentre(null);
            setProblem(null);
        } catch {
            setProblem(copy.common.failed);
        }
    }

    /** Saves one list after another. What was saved leaves the page, so trying again cannot save it twice. */
    async function save(event: FormEvent) {
        event.preventDefault();
        if (saving !== null || drafts.length === 0 || checked.some((result) => result.voters.length === 0 || result.tooMany)) return;
        const all = titles();
        const total = drafts.length;
        setProblem(null);
        let done = 0;
        let url = indexUrl;
        const stop = (message: string) => {
            setDrafts((left) => left.slice(done));
            setSaving(null);
            setProblem(done === 0 ? message : `${words.partly.replace(':count', number(done))} ${message}`);
        };
        for (const [index, draft] of drafts.entries()) {
            setSaving({ done: index + 1, total });
            const voters = checked[index].voters.map((voter) => ({
                serial: voter.serial, voter_no: voter.voterNo, name: voter.name, father: voter.father ?? '', mother: voter.mother ?? '',
                address: voter.address ?? '', birth_date: voter.birthDate ?? '', area: voter.area,
            }));
            const body = {
                title: all[index], note: note.trim(), voter_centre_id: centre, details: JSON.stringify(draft.details), voters: JSON.stringify(voters), file: draft.file,
            };
            send.transform(() => body);
            let refused = '';
            try {
                const result = await send.post(storeUrl, { onError: (errors) => { refused = Object.values(errors)[0] ?? copy.common.failed; } });
                if (!result) return stop(refused || copy.common.failed);
                url = total === 1 ? result.url : indexUrl;
            } catch {
                return stop(copy.common.failed);
            }
            done++;
        }
        setSaved(url);
    }

    const first = drafts[0];
    const columnName = (index: number) => first?.table.header?.[index] || `${words.column} ${number(index + 1)}`;
    const issueText = (result: Checked) => (Object.entries(result.counts) as [IssueCode, number][])
        .filter(([, count]) => count > 0).map(([code, count]) => `${copy.issues[code]}: ${number(count)}`).join(' · ');
    const shown = (field: VoterField, value: string) => (field === 'birthDate' ? day(value)
        : locale === 'bn' && (field === 'serial' || field === 'voterNo') ? value.replace(/[0-9]/g, (digit) => number(Number(digit))) : value);
    const headings: Record<string, string> = copy.fields;

    return (
        <VoterPage title={words.title} back={indexUrl}>
            <form onSubmit={save} className="space-y-4">
                <Card title={words.step1}>
                    <div className="space-y-4">
                        <Field id="title" label={copy.fields.title} hint={words.titleHint}>
                            <input id="title" className={fieldControl} maxLength={MAX_TITLE} value={title} aria-describedby="title-hint"
                                onChange={(event) => { setTitle(event.currentTarget.value); setTitleTyped(event.currentTarget.value !== ''); }} />
                        </Field>
                        <Field id="note" label={`${copy.fields.note} (${copy.common.optional})`}>
                            <textarea id="note" className={fieldControl + ' py-2'} rows={2} maxLength={500} value={note} onChange={(event) => setNote(event.currentTarget.value)} />
                        </Field>
                        <fieldset>
                            <legend className="mb-1 font-medium">{words.type}</legend>
                            <div className="flex flex-wrap gap-2">
                                {(['pdf', 'csv'] as const).map((option) => (
                                    <button key={option} type="button" className={chipLink} aria-current={kind === option ? 'true' : undefined}
                                        onClick={() => { if (kind !== option) { readId.current++; setKind(option); forget(); } }}><IconLabel icon={option === 'pdf' ? 'file' : 'list'}>
                                        {option === 'pdf' ? words.pdf : words.csv}
                                    </IconLabel></button>
                                ))}
                            </div>
                        </fieldset>
                        <Field id="list-file" label={words.file} hint={kind === 'pdf' ? words.fileHintPdf : words.fileHintCsv}>
                            <div className="mt-1">
                                <FilePicker key={kind} id="list-file" names={names} multiple={kind === 'pdf'} inputRef={input} describedBy="list-file-hint"
                                    accept={kind === 'pdf' ? '.pdf,application/pdf' : '.csv,.tsv,.txt,text/csv,text/plain'} disabled={reading !== null || saving !== null}
                                    onChange={(event) => void pick(event.currentTarget.files)} />
                            </div>
                        </Field>
                        {kind === 'csv' && (
                            <Button variant="secondary" onClick={() => downloadPhoto(new Blob(['\ufeff' + sampleCsv()], { type: 'text/csv;charset=utf-8' }), 'voter-list-sample.csv')}>
                                <IconLabel icon="download">{words.sample}</IconLabel>
                            </Button>
                        )}
                        {reading && (
                            <div className="flex flex-wrap items-center gap-3" role="status">
                                <span className="font-medium">
                                    {words.reading.replace(':page', number(reading.page)).replace(':pages', number(reading.pages))}
                                    {reading.files > 1 && ' · ' + words.readingFile.replace(':file', number(reading.file)).replace(':files', number(reading.files))}
                                </span>
                                <Button variant="secondary" onClick={() => { readId.current++; refuse(words.stopped); }}><IconLabel icon="close">{words.stop}</IconLabel></Button>
                            </div>
                        )}
                    </div>
                </Card>

                {problem && <Notice tone="error">{problem}</Notice>}

                {first && (
                    <>
                        <Card title={words.step2}>
                            <div className="space-y-4">
                                {drafts.map((draft, index) => {
                                    const result = checked[index];
                                    const count = result.voters.length;

                                    return (
                                        <div key={draft.key} className="space-y-2">
                                            <p className="font-semibold text-ink wrap-anywhere">{drafts.length > 1 ? titles()[index] + ' · ' : ''}{words.read.replace(':count', number(count))}</p>
                                            {draft.total !== null && (draft.total === count
                                                ? <Notice tone="success">{words.matched}</Notice>
                                                : <Notice tone="error">{words.mismatch.replace(':total', number(draft.total)).replace(':count', number(count))}</Notice>)}
                                            {draft.unread > 0 && <Notice tone="error">{words.unread.replace(':count', number(draft.unread))}</Notice>}
                                            {result.rowsRead > count && <Notice tone="error">{words.leftOut.replace(':count', number(result.rowsRead - count))} · {issueText(result)}</Notice>}
                                            {result.blanked > 0 && <Notice tone="neutral">{words.blanked.replace(':count', number(result.blanked))}</Notice>}
                                            {draft.ignored && draft.ignored.count > 0 && (
                                                <details className="rounded-control border border-line px-3 py-2">
                                                    <summary className="min-h-11 cursor-pointer py-2 font-semibold"><IconLabel icon="info">{words.ignored.replace(':count', number(draft.ignored.count))}</IconLabel></summary>
                                                    <ul className="list-disc ps-5 text-sm wrap-anywhere">{draft.ignored.samples.map((sample) => <li key={sample}>{sample}</li>)}</ul>
                                                </details>
                                            )}
                                        </div>
                                    );
                                })}

                                {!first.commission && (
                                    <fieldset>
                                        <legend className="mb-2 font-semibold">{words.mapping}</legend>
                                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                            {IMPORT_FIELDS.map((field) => (
                                                <Field key={field} id={'column-' + field} label={headings[field]}>
                                                    <Select id={'column-' + field} value={first.mapping[field] ?? ''} onChange={(event) => {
                                                        const mapping = { ...first.mapping };
                                                        if (event.currentTarget.value === '') delete mapping[field];
                                                        else mapping[field] = Number(event.currentTarget.value);
                                                        setDrafts([{ ...first, mapping }]);
                                                    }}>
                                                        <option value="">{words.notThere}</option>
                                                        {Array.from({ length: first.table.columns }, (_, column) => <option key={column} value={column}>{columnName(column)}</option>)}
                                                    </Select>
                                                </Field>
                                            ))}
                                        </div>
                                    </fieldset>
                                )}

                                {checked[0] && checked[0].voters.length > 0 && (
                                    <div>
                                        <h3 className="mb-2 font-semibold">{words.preview}</h3>
                                        <div className="overflow-x-auto rounded-control border border-line" tabIndex={0} role="region" aria-label={words.preview}>
                                            <table className="w-full min-w-[46rem] text-left text-sm">
                                                <thead className="bg-carbon"><tr>{PREVIEW.map((field) => <th key={field} scope="col" className="px-3 py-2 font-semibold">{headings[field]}</th>)}</tr></thead>
                                                <tbody className="divide-y divide-line">
                                                    {checked[0].voters.slice(0, 5).map((voter) => (
                                                        <tr key={voter.voterNo}>{PREVIEW.map((field) => <td key={field} className="px-3 py-2">{shown(field, String(voter[field] ?? '')) || copy.common.none}</td>)}</tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </Card>

                        <Card title={words.step3}>
                            <div className="space-y-4">
                                <p className="text-muted">{words.centreHint}</p>
                                <div className="flex flex-wrap gap-2">
                                    <button type="button" className={chipLink} aria-current={centre === '' ? 'true' : undefined} onClick={() => setCentre('')}><IconLabel icon="clock">{words.later}</IconLabel></button>
                                    {known.map((entry) => (
                                        <button key={entry.id} type="button" className={chipLink} aria-current={centre === String(entry.id) ? 'true' : undefined} onClick={() => setCentre(String(entry.id))}><IconLabel icon="pin">{entry.name}</IconLabel></button>
                                    ))}
                                    {newCentre === null && <button type="button" className={chipLink} onClick={() => setNewCentre('')}><IconLabel icon="plus">{words.newCentre}</IconLabel></button>}
                                </div>
                                {newCentre !== null && (
                                    <div className="flex flex-wrap items-end gap-2">
                                        <div className="min-w-60 flex-1">
                                            <Field id="new-centre" label={copy.centres.centre}>
                                                <input id="new-centre" className={fieldControl} maxLength={150} autoFocus value={newCentre} onChange={(event) => setNewCentre(event.currentTarget.value)}
                                                    onKeyDown={(event) => { if (event.key === 'Enter') void saveCentre(event); }} />
                                            </Field>
                                        </div>
                                        <Button variant="primary" disabled={addCentre.processing || newCentre.trim() === ''} onClick={(event) => void saveCentre(event)}><IconLabel icon="plus">{copy.common.add}</IconLabel></Button>
                                        <Button variant="secondary" onClick={() => setNewCentre(null)}><IconLabel icon="close">{copy.common.cancel}</IconLabel></Button>
                                    </div>
                                )}
                            </div>
                        </Card>

                        {drafts.length === 1 && (
                            <Card title={words.fromFile}>
                                <DetailsFields details={first.details} onChange={(key, value) => setDrafts([{ ...first, details: { ...first.details, [key]: value } }])} />
                            </Card>
                        )}

                        {saving && <p role="status" className="font-semibold">{words.savingList.replace(':done', number(saving.done)).replace(':total', number(saving.total))}</p>}
                        <FormFooter cancel={indexUrl} saving={saving !== null} disabled={rows === 0 || checked.some((result) => result.voters.length === 0)} />
                    </>
                )}
            </form>
        </VoterPage>
    );
}
