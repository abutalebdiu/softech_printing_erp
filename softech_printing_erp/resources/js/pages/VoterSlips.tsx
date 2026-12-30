import { router, useHttp } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState, type InputHTMLAttributes } from 'react';
import DataTable, { type Column } from '../layouts/DataTable';
import { Button, Card, chipLink, EmptyState, Field, fieldControl, IconLabel, Notice } from '../layouts/ui';
import Icon from '../shop/Icon';
import { downloadPhoto } from '../photo/exports';
import {
    candidateDefaults, DESIGN_IDS, placeOf, previewVoter, ROLES, toDrawing,
    type CandidatePictures, type DesignId, type SavedCandidate,
} from '../voterslip/candidate';
import { candidatePdf } from '../voterslip/candidatePdf';
import {
    LIMITS, PER_SHEET_CHOICES, partsOf, shownFields, SLIP_FIELDS, sortVoters, toLatinDigits, trimVoter,
    type PerSheet, type Printer, type SlipField, type SlipLang, type Voter,
} from '../voterslip/model';
import { batchPdf } from '../voterslip/pdf';
import PickVoters, { type Choice, type Picked, type Who } from '../voterslip/PickVoters';
import { forgetBrowserLists } from '../voterslip/vault';
import { Facts, IconAction, LinkButton, RowActions, SlipPreview, usePictures, useVoter, VoterPage, type Gate, type ListRow } from '../voterslip/ui';

type Candidate = SavedCandidate & { picturesUrl: string };
type Run = { id: number; at: string; candidate: string | null; count: number; size: number; showUrl: string; againUrl: string };
type Preset = {
    step?: number; lists?: number[]; candidate?: number | null; who?: Who; from?: number | null; to?: number | null; picked: Picked[];
    sort?: Choice['sort']; design?: DesignId | null; size?: PerSheet; language?: SlipLang; fields?: SlipField[];
};
type Props = {
    gate: Gate; today: string; lists: ListRow[]; centres: { id: number; name: string }[]; candidates: Candidate[]; runs: Run[];
    printer: { name: string; address: string; phone: string }; preset: Preset; limits: { run: number; part: number; picked: number };
    urls: { make: string; search: string; sample: string; newList: string; newCandidate: string };
};
type Made = { run: { id: number; count: number; parts: number; url: string }; voters: Voter[]; candidate: (SavedCandidate & CandidatePictures) | null };
type Request = {
    candidate: number | null; who: Who; lists: number[]; from: number | null; to: number | null; picked: number[]; sort: string; design: DesignId | null;
    size: number; language: SlipLang; fields: SlipField[]; printer_name: string; printer_address: string; printer_phone: string; printed_on: string;
};

const card = 'flex min-h-20 w-full flex-col items-start rounded-card border-2 border-line bg-white p-4 text-left hover:border-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 aria-pressed:border-blue-700 aria-pressed:bg-blue-50';
/** The picture of each of the four steps, in their order. */
const stepIcons = ['users', 'list', 'image', 'printer'] as const;

export default function VoterSlips({ gate, today, lists, centres, candidates, runs, printer, preset, limits, urls }: Props) {
    const { locale, copy, number, moment } = useVoter();
    const words = copy.make;
    const known = (id: number | null | undefined) => candidates.find((candidate) => candidate.id === id)?.id ?? null;
    const [tab, setTab] = useState<'new' | 'old'>(gate.allowed ? 'new' : 'old');
    const [step, setStep] = useState(preset.step ?? (known(preset.candidate) !== null ? 2 : 1));
    const [candidateId, setCandidateId] = useState<number | null>(known(preset.candidate));
    const [choice, setChoice] = useState<Choice>({
        lists: preset.lists ?? (preset.picked.length > 0 ? [...new Set(preset.picked.map((voter) => voter.listId))] : lists.length === 1 ? [lists[0].id] : []),
        who: preset.who ?? 'all', from: String(preset.from ?? ''), to: String(preset.to ?? ''), picked: preset.picked, sort: preset.sort ?? 'serial',
    });
    const [design, setDesign] = useState<DesignId>(preset.design ?? 'tall');
    const [size, setSize] = useState<PerSheet>(preset.size ?? 6);
    const [language, setLanguage] = useState<SlipLang>(preset.language ?? locale);
    const [fields, setFields] = useState<SlipField[]>(preset.fields ?? ['father', 'address']);
    const [voteDate, setVoteDate] = useState('');
    // The line under the heading of a plain slip, typed by the shop.
    const [election, setElection] = useState('');
    const [shop, setShop] = useState(printer);
    const [printedOn, setPrintedOn] = useState(today);
    const [sample, setSample] = useState<Voter | null>(null);
    const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
    const [made, setMade] = useState<{ count: number; files: Blob[] } | null>(null);
    const [problem, setProblem] = useState<string | null>(null);
    // The voters the server gave are kept until the PDF is made, so a failed drawing does not ask for them again.
    const received = useRef<Made | null>(null);
    const make = useHttp<Request, Made>({} as Request);
    const getSample = useHttp<Record<string, string>, { voter: Voter | null }>({});
    const heading = useRef<HTMLHeadingElement>(null);

    const candidate = candidates.find((entry) => entry.id === candidateId) ?? null;
    const pictures = usePictures(candidate?.picturesUrl ?? null);
    const drawing = useMemo(() => (candidate === null || pictures === null ? null : toDrawing(candidate, pictures, design, language)), [candidate, pictures, design, language]);
    const chosenLists = lists.filter((list) => choice.lists.includes(list.id));
    const range = { from: Number(toLatinDigits(choice.from)), to: Number(toLatinDigits(choice.to)) };
    const rangeValid = Number.isInteger(range.from) && Number.isInteger(range.to) && range.from >= 1 && range.to >= range.from;
    const count = choice.who === 'some' ? choice.picked.length
        : chosenLists.reduce((sum, list) => sum + (choice.who === 'all' ? list.count : rangeValid ? Math.max(0, Math.min(range.to, list.count) - range.from + 1) : 0), 0);
    const shown = shownFields(fields, size);
    const sampleList = chosenLists[0]?.id;
    const chosen = choice.who === 'some' ? choice.picked.length > 0
        : chosenLists.length > 0 && chosenLists.every((list) => list.centre !== null) && (choice.who !== 'range' || rangeValid);
    const printerFilled = shop.name.trim() !== '' && shop.address.trim() !== '' && shop.phone.trim() !== '' && printedOn !== '';
    const ready = [true, chosen && count <= limits.run, chosen && count <= limits.run];

    useEffect(() => {
        void forgetBrowserLists().catch(() => undefined);
    }, []);

    // The first voter of the first chosen list shows how the slips will really look.
    useEffect(() => {
        if (sampleList === undefined || !gate.allowed) return setSample(null);
        let current = true;
        getSample.get(urls.sample + '?list=' + sampleList).then((result) => {
            if (current) setSample(result?.voter ?? null);
        }).catch(() => undefined);

        return () => {
            current = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sampleList]);

    function go(next: number) {
        setStep(next);
        setProblem(null);
        window.setTimeout(() => heading.current?.focus(), 0);
    }

    function printerLine(total: number): Printer {
        return { name: shop.name, address: shop.address, phone: shop.phone, quantity: total, date: printedOn };
    }

    async function draw(data: Made) {
        const voters = sortVoters(data.voters, choice.sort).map((voter) => trimVoter(voter, shown));
        const parts = partsOf(voters, limits.part);
        const files: Blob[] = [];
        const person = data.candidate === null ? null : toDrawing(data.candidate, data.candidate, design, language);
        for (const [index, part] of parts.entries()) {
            setBusy({ done: index + 1, total: parts.length });
            files.push(person === null
                ? await batchPdf(part, language, election, voteDate, size, printerLine(voters.length))
                : await candidatePdf(part, language, data.candidate?.vote_date ?? '', person, printerLine(voters.length), size));
        }
        setMade({ count: voters.length, files });
        received.current = null;
    }

    async function create() {
        if (busy !== null || !chosen || !printerFilled) return;
        setProblem(null);
        setBusy({ done: 0, total: 0 });
        try {
            if (received.current === null) {
                make.transform(() => ({
                    candidate: candidateId, who: choice.who, lists: choice.lists, from: choice.who === 'range' ? range.from : null, to: choice.who === 'range' ? range.to : null,
                    picked: choice.who === 'some' ? choice.picked.map((voter) => voter.id) : [], sort: choice.sort, design: candidateId === null ? null : design, size, language, fields,
                    printer_name: shop.name.trim(), printer_address: shop.address.trim(), printer_phone: shop.phone.trim(), printed_on: printedOn,
                }));
                let refused = '';
                const result = await make.post(urls.make, { onError: (errors) => { refused = Object.values(errors)[0] ?? copy.common.failed; } });
                if (!result) {
                    setProblem(refused || copy.common.failed);
                    setBusy(null);

                    return;
                }
                received.current = result;
            }
            await draw(received.current);
            router.reload({ only: ['runs'] });
        } catch {
            setProblem(received.current === null ? copy.common.failed : words.pdfFailed);
        }
        setBusy(null);
    }

    /** Any change of choice means the voters or the slips are no longer what was received. */
    const forget = () => {
        received.current = null;
        setMade(null);
    };

    const printerField = (key: 'name' | 'address' | 'phone', label: string, max: number, extra: InputHTMLAttributes<HTMLInputElement> = {}) => (
        <Field id={'printer-' + key} label={label}>
            <input id={'printer-' + key} className={fieldControl} required maxLength={max} value={shop[key]} {...extra}
                onChange={(event) => { const value = event.currentTarget.value; setShop((all) => ({ ...all, [key]: value })); forget(); }} />
        </Field>
    );

    const roleName = (entry: SavedCandidate) => candidateDefaults[locale].roles[ROLES.indexOf(entry.role)];
    const sheets = Math.ceil(count / size);
    const summary: [string, string][] = [
        [words.forWhom, candidate?.name ?? words.plain],
        [words.list, chosenLists.map((list) => list.title).join(', ') || copy.common.none],
        [words.slips, (choice.who === 'range' ? '≈ ' : '') + number(count)],
        [words.pages, words.perPage.replace(':count', number(size))],
        [words.paper, words.sheets.replace(':count', number(sheets))],
        [words.pdfs, words.sheets.replace(':count', number(Math.ceil(count / limits.part)))],
    ];

    const columns: Column<Run>[] = [
        { id: 'at', header: words.when, cell: (row) => moment(row.at) },
        { id: 'whose', header: words.whose, cell: (row) => <span className="wrap-anywhere">{row.candidate ?? words.plain}</span> },
        { id: 'count', header: words.count, cell: (row) => <span className="tabular-nums">{number(row.count)}</span> },
        { id: 'size', header: words.measure, cell: (row) => words.onA4.replace(':count', number(row.size)) },
        {
            id: 'action', header: copy.common.action, end: true,
            cell: (row) => (
                <RowActions>
                    <IconAction icon="eye" label={`${copy.common.view}: ${moment(row.at)}`} href={row.showUrl} />
                    {gate.allowed && <IconAction icon="rotate" label={`${words.againMake}: ${moment(row.at)}`} href={row.againUrl} />}
                </RowActions>
            ),
        },
    ];

    return (
        <VoterPage title={words.title} gate={gate}>
            <div className="flex flex-wrap gap-2" role="group" aria-label={words.title}>
                {gate.allowed && <button type="button" className={chipLink} aria-current={tab === 'new' ? 'true' : undefined} onClick={() => setTab('new')}><IconLabel icon="plus">{words.tabNew}</IconLabel></button>}
                <button type="button" className={chipLink} aria-current={tab === 'old' ? 'true' : undefined} onClick={() => setTab('old')}><IconLabel icon="clock">{words.tabOld} ({number(runs.length)})</IconLabel></button>
            </div>

            {tab === 'old' && (runs.length === 0 ? <EmptyState message={words.noRuns} /> : <DataTable caption={words.tabOld} columns={columns} rows={runs} rowKey={(row) => row.id} />)}

            {tab === 'new' && gate.allowed && (
                <>
                    <ol className="flex flex-wrap gap-2">
                        {words.steps.map((label, index) => {
                            const at = index + 1;
                            const open = at < step || (at > step && ready.slice(0, at - 1).every(Boolean));

                            return (
                                <li key={label}>
                                    <button type="button" disabled={at !== step && !open} aria-current={at === step ? 'step' : undefined} onClick={() => go(at)}
                                        className={'flex min-h-11 items-center gap-2 rounded-full border-2 px-4 font-semibold disabled:opacity-60 ' + (at === step ? 'border-blue-700 bg-blue-700 text-white' : 'border-line bg-white text-blue-800')}>
                                        <Icon name={at < step ? 'check' : stepIcons[index]} className="size-5 shrink-0" />
                                        <span aria-hidden="true">{number(at)}</span>{label}
                                    </button>
                                </li>
                            );
                        })}
                    </ol>

                    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
                        <div className="min-w-0 space-y-4">
                            <h2 ref={heading} tabIndex={-1} className="sr-only">{words.steps[step - 1]}</h2>

                            {step === 1 && (
                                <Card title={words.steps[0]}>
                                    <div className="grid gap-3 sm:grid-cols-2">
                                        {candidates.map((entry) => (
                                            <button key={entry.id} type="button" className={card} aria-pressed={candidateId === entry.id} onClick={() => { setCandidateId(entry.id); forget(); }}>
                                                <span className="flex items-center gap-2 font-bold text-ink wrap-anywhere"><Icon name={candidateId === entry.id ? 'check' : 'users'} className="size-5 shrink-0 text-blue-700" />{entry.name}</span>
                                                <span className="text-sm text-muted">{[roleName(entry), placeOf(entry, locale)].filter(Boolean).join(' · ')}</span>
                                                {entry.symbol_name && <span className="text-sm font-semibold text-blue-900">{copy.candidates.symbol}: {entry.symbol_name}</span>}
                                            </button>
                                        ))}
                                        <button type="button" className={card} aria-pressed={candidateId === null} onClick={() => { setCandidateId(null); forget(); }}>
                                            <span className="flex items-center gap-2 font-bold text-ink"><Icon name={candidateId === null ? 'check' : 'file'} className="size-5 shrink-0 text-blue-700" />{words.noCandidate}</span>
                                            <span className="text-sm text-muted">{words.plain}</span>
                                            <span className="text-sm text-muted">{words.plainHint}</span>
                                        </button>
                                    </div>
                                    <div className="mt-3"><LinkButton href={urls.newCandidate} icon="plus">{words.newCandidate}</LinkButton></div>
                                </Card>
                            )}

                            {step === 2 && (
                                <Card title={words.steps[1]}>
                                    <PickVoters choice={choice} onChange={(change) => { setChoice((all) => ({ ...all, ...change })); forget(); }} lists={lists} centres={centres}
                                        searchUrl={urls.search} newListUrl={urls.newList} most={limits.picked} />
                                    {count > limits.run && <Notice tone="error" className="mt-4">{number(count)} / {number(limits.run)}</Notice>}
                                </Card>
                            )}

                            {step === 3 && (
                                <Card title={words.steps[2]}>
                                    <div className="space-y-5">
                                        {candidate !== null && (
                                            <fieldset>
                                                <legend className="mb-2 font-bold text-ink">{words.design}</legend>
                                                <div className="flex flex-wrap gap-2">
                                                    {DESIGN_IDS.map((id) => (
                                                        <button key={id} type="button" className={chipLink} aria-current={design === id ? 'true' : undefined} onClick={() => { setDesign(id); forget(); }}><IconLabel icon={design === id ? 'check' : 'image'}>{words.designs[id]}</IconLabel></button>
                                                    ))}
                                                </div>
                                            </fieldset>
                                        )}
                                        <fieldset>
                                            <legend className="mb-2 font-bold text-ink">{words.size}</legend>
                                            <div className="flex flex-wrap gap-2">
                                                {PER_SHEET_CHOICES.map((option) => (
                                                    <button key={option} type="button" className={chipLink} aria-current={size === option ? 'true' : undefined} onClick={() => { setSize(option); forget(); }}><IconLabel icon={size === option ? 'check' : 'grid'}>{words.sizes[option]}</IconLabel></button>
                                                ))}
                                            </div>
                                            {size === 14 && <Notice tone="neutral" className="mt-2">{words.note14}</Notice>}
                                            {(size === 8 || size === 10) && <Notice tone="neutral" className="mt-2">{words.note8}</Notice>}
                                        </fieldset>
                                        {size !== 14 && (
                                            <fieldset>
                                                <legend className="mb-2 font-bold text-ink">{words.fields}</legend>
                                                <div className="flex flex-wrap gap-2">
                                                    {SLIP_FIELDS.map((field) => (
                                                        <label key={field} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-2 border-line bg-white px-4 font-semibold has-checked:border-blue-700 has-checked:bg-blue-50 has-disabled:opacity-50">
                                                            <input type="checkbox" className="size-4" disabled={shownFields([field], size).length === 0} checked={fields.includes(field)}
                                                                onChange={(event) => { setFields(event.currentTarget.checked ? [...fields, field] : fields.filter((entry) => entry !== field)); forget(); }} />
                                                            {words.fieldNames[field]}
                                                        </label>
                                                    ))}
                                                </div>
                                            </fieldset>
                                        )}
                                        <fieldset>
                                            <legend className="mb-2 font-bold text-ink">{words.language}</legend>
                                            <div className="flex gap-2">
                                                {(['bn', 'en'] as const).map((option) => (
                                                    <button key={option} type="button" lang={option} className={chipLink} aria-current={language === option ? 'true' : undefined} onClick={() => { setLanguage(option); forget(); }}><IconLabel icon="globe">
                                                        {option === 'bn' ? 'বাংলা' : 'English'}
                                                    </IconLabel></button>
                                                ))}
                                            </div>
                                        </fieldset>
                                        {candidate === null && (
                                            <div className="grid max-w-2xl items-start gap-4 sm:grid-cols-2">
                                                <Field id="election-name" label={`${words.electionName} (${copy.common.optional})`}>
                                                    <input id="election-name" maxLength={150} className={fieldControl} value={election}
                                                        onChange={(event) => { setElection(event.currentTarget.value); forget(); }} />
                                                </Field>
                                                <Field id="vote-date" label={`${copy.candidates.voteDate} (${copy.common.optional})`}>
                                                    <input id="vote-date" type="date" min="2000-01-01" max="2100-12-31" className={fieldControl} value={voteDate}
                                                        onChange={(event) => { setVoteDate(event.currentTarget.value); forget(); }} />
                                                </Field>
                                            </div>
                                        )}
                                    </div>
                                </Card>
                            )}

                            {step === 4 && (
                                <Card title={words.printer}>
                                    <div className="space-y-4">
                                        <p className="text-muted">{words.printerHint}</p>
                                        <div className="grid gap-4 sm:grid-cols-2">
                                            {printerField('name', words.printerName, LIMITS.printerName)}
                                            {printerField('address', words.printerAddress, LIMITS.printerAddress)}
                                            {printerField('phone', words.printerPhone, LIMITS.printerPhone, { inputMode: 'tel' })}
                                            <Field id="printed-on" label={words.printedOn}>
                                                <input id="printed-on" type="date" className={fieldControl} value={printedOn} onChange={(event) => { setPrintedOn(event.currentTarget.value); forget(); }} />
                                            </Field>
                                        </div>
                                        {!chosen && <Notice tone="error">{words.chooseListFirst}</Notice>}
                                        {problem && <Notice tone="error">{problem}</Notice>}
                                        {made === null ? (
                                            <div className="flex flex-wrap items-center gap-3">
                                                <Button variant="accent" disabled={busy !== null || !chosen || !printerFilled || count > limits.run} onClick={() => void create()}>
                                                    <IconLabel icon="printer">{words.make}</IconLabel>
                                                </Button>
                                                {busy !== null && <span role="status" className="font-semibold">{busy.total === 0 ? words.gathering : words.making.replace(':done', number(busy.done)).replace(':total', number(busy.total))}</span>}
                                            </div>
                                        ) : (
                                            <div className="space-y-3">
                                                <Notice tone="success">{words.made} · {words.slips}: {number(made.count)}</Notice>
                                                <p className="text-muted">{words.actualSize}</p>
                                                <div className="flex flex-wrap gap-2">
                                                    {made.files.map((file, index) => (
                                                        <Button key={index} variant="accent" onClick={() => downloadPhoto(file, `voter-slips-${index + 1}.pdf`)}>
                                                            <IconLabel icon="download">{words.download.replace(':part', String(index + 1))}</IconLabel>
                                                        </Button>
                                                    ))}
                                                    <Button variant="secondary" onClick={() => { forget(); go(1); }}><IconLabel icon="rotate">{words.again}</IconLabel></Button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </Card>
                            )}

                            <div className="flex flex-wrap justify-between gap-2">
                                {step > 1 ? <Button variant="secondary" onClick={() => go(step - 1)}><IconLabel icon="back">{words.previous}</IconLabel></Button> : <span />}
                                {step < 4 && <Button variant="primary" disabled={!ready[step - 1]} onClick={() => go(step + 1)}><IconLabel icon="forward">{words.next}</IconLabel></Button>}
                            </div>
                        </div>

                        <div className="min-w-0 space-y-4">
                            <Card title={words.summary}>
                                <Facts narrow rows={summary} />
                            </Card>
                            <Card title={words.preview}>
                                {candidate !== null && drawing === null
                                    ? <p role="status" className="text-muted">{copy.candidates.loading}</p>
                                    : <SlipPreview voter={trimVoter(sample ?? previewVoter(language), shown)} lang={language} size={size} candidate={drawing}
                                        election={election} date={candidate?.vote_date ?? voteDate} printer={printerLine(Math.max(count, 1))} label={words.preview} />}
                            </Card>
                        </div>
                    </div>
                </>
            )}
        </VoterPage>
    );
}
