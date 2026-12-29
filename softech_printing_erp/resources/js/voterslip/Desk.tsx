import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Card, fieldControl, Notice } from '../layouts/ui';
import { downloadPhoto } from '../photo/exports';
import CandidatePanel, { CandidateSlip, type SlipKind } from './CandidatePanel';
import { previewVoter, slipsPerPage, type Candidate } from './candidate';
import { candidatePdf } from './candidatePdf';
import type { SlipCopy } from './copy';
import {
    addToBatch, centres, cleanText, LAYOUTS, LIMITS, lookup, partsOf, PER_SHEET_CHOICES, sampleVoters, slipContent, toBanglaDigits,
    toLatinDigits, votersAt, type PerSheet, type Place, type Printer, type SlipContent, type SlipLang, type Voter,
} from './model';
import { batchPdf } from './pdf';
import { send } from './send';
import { drawSlip, loadSlipFonts } from './slip';

export type Shop = { id: number; name_bn: string; name_en: string | null; address_bn: string | null; address_en: string | null };

const chip = 'flex min-h-11 cursor-pointer items-center gap-3 rounded-control border border-line px-3 has-[:checked]:border-blue-700 has-[:checked]:bg-blue-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue-700';
const heading = 'text-lg font-bold text-ink';
const divided = 'space-y-3 border-t-2 border-dashed border-line pt-4';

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

/**
 * Where the slips are made, once a list is open: the kind of slip and its settings, then whose slips to make (a whole
 * area, or people found one at a time), with the slip that will be printed kept in view beside them.
 */
export default function Desk({ copy, locale, shop, voters, election, today, printedUrl, kind, onKind, candidate, onCandidate, approved, onApproved, saved }: {
    copy: SlipCopy; locale: 'bn' | 'en'; shop: Shop; voters: Voter[]; election: string; today: string; printedUrl: string;
    kind: SlipKind; onKind: (kind: SlipKind) => void; candidate: Candidate; onCandidate: (change: Partial<Candidate>) => void;
    approved: boolean; onApproved: (approved: boolean) => void; saved: boolean;
}) {
    const places = useMemo(() => centres(voters), [voters]);
    const centreNames = useMemo(() => [...new Set(places.map((place) => place.centre))], [places]);
    // A list with one centre, or one place, needs no choosing: most Commission lists are one voter area.
    const [centre, setCentre] = useState(() => (centreNames.length === 1 ? centreNames[0] : ''));
    const [placeAt, setPlaceAt] = useState(() => (places.length === 1 ? '0' : ''));
    const [query, setQuery] = useState('');
    const [batch, setBatch] = useState<Voter[]>([]);
    const [lang, setLang] = useState<SlipLang>(locale);
    const [date, setDate] = useState('');
    const [perSheet, setPerSheet] = useState<PerSheet>(8);
    const [making, setMaking] = useState(false);
    const [result, setResult] = useState<{ text: string; problem: boolean } | null>(null);
    const [areaResult, setAreaResult] = useState<{ text: string; problem: boolean } | null>(null);
    const place = placeAt === '' ? null : places[Number(placeAt)] ?? null;
    const parts = useMemo(() => (place ? partsOf(votersAt(voters, place.area, place.centre)) : []), [voters, place]);
    const inPlace = parts.reduce((total, part) => total + part.length, 0);
    const answer = useMemo(() => lookup(voters, query, centre === '' ? null : centre), [voters, query, centre]);
    const number = useMemo(() => new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD'), [locale]);
    const digits = (value: string) => (locale === 'bn' ? toBanglaDigits(value) : value);
    const placeLabel = (entry: Place) => (entry.area === '' ? copy.area.noArea : entry.area) + ' · ' + entry.centre + ' (' + number.format(entry.count) + ' ' + copy.area.people + ')';
    // The printer's line starts as the shop's own name and address, in the slip's language, until something else is typed.
    const [printerOpen, setPrinterOpen] = useState(false);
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
            setAreaResult(await printSlips(part, inPlace, 'voter-slips-' + today + '-area-' + (index + 1) + 'of' + parts.length + '.pdf', copy.area.done));
        } catch {
            setAreaResult({ text: copy.batch.failed, problem: true });
        } finally {
            setMaking(false);
        }
    }

    return (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
            <div className="min-w-0 xl:col-start-1 xl:row-start-1">
                <Card title={copy.steps.setup}>
                    <div className="space-y-5">
                        <CandidatePanel copy={copy} lang={lang} kind={kind} onKind={onKind} candidate={candidate} onChange={onCandidate}
                            voter={batch[0] ?? previewVoter(lang)} date={date} printer={printerFor(batch.length || slipsPerPage(candidate.design))} saved={saved} number={number} />

                        <div className="flex flex-wrap gap-x-8 gap-y-4">
                            <fieldset className="space-y-2">
                                <legend className="font-semibold text-ink">{copy.batch.language}</legend>
                                <div className="flex flex-wrap gap-3">
                                    {(['bn', 'en'] as const).map((option) => (
                                        <label key={option} className={chip}>
                                            <input type="radio" name="slip-lang" className="size-5" checked={lang === option} onChange={() => setLang(option)} />
                                            {copy.batch[option]}
                                        </label>
                                    ))}
                                </div>
                            </fieldset>
                            {!forCandidate && <fieldset className="space-y-2">
                                <legend className="font-semibold text-ink">{copy.batch.perSheet}</legend>
                                <div className="flex flex-wrap gap-3">
                                    {PER_SHEET_CHOICES.map((option) => (
                                        <label key={option} className={chip}>
                                            <input type="radio" name="slip-per-sheet" className="size-5" checked={perSheet === option} onChange={() => setPerSheet(option)} />
                                            {digits(String(option))}{copy.batch.perSheetUnit}
                                        </label>
                                    ))}
                                </div>
                            </fieldset>}
                        </div>

                        <div className="max-w-xs">
                            <label htmlFor="slip-date" className="block font-semibold text-ink">{copy.batch.date}</label>
                            <input id="slip-date" type="date" className={fieldControl} value={date} aria-describedby="slip-date-hint" onChange={(event) => setDate(event.currentTarget.value)} />
                            <p id="slip-date-hint" className="mt-1 text-sm text-muted">{copy.batch.dateHint}</p>
                        </div>

                        {!forCandidate && <p className="text-ink wrap-anywhere"><span className="font-semibold">{copy.batch.election}: </span>{election}</p>}

                        <details className="rounded-control border border-line" open={printerOpen} onToggle={(event) => setPrinterOpen(event.currentTarget.open)}>
                            <summary className="min-h-11 cursor-pointer px-3 py-2.5 font-semibold text-ink wrap-anywhere">
                                {copy.batch.printerTitle}: <span className="font-normal text-muted">{printerOn ? printerName : copy.batch.printerNone}</span>
                            </summary>
                            <div className="space-y-3 border-t border-line p-3">
                                <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium text-ink">
                                    <input type="checkbox" className="size-5 shrink-0" checked={printerOn} aria-describedby="printer-hint" onChange={(event) => setPrinterOn(event.currentTarget.checked)} />
                                    {copy.batch.printerOn}
                                </label>
                                <p id="printer-hint" className="text-sm text-muted">{copy.batch.printerHint}</p>
                                {printerOn ? (
                                    <>
                                        <div>
                                            <label htmlFor="printer-name" className="block font-medium text-ink">{copy.batch.printerName}</label>
                                            <input id="printer-name" type="text" maxLength={LIMITS.printerName} className={fieldControl} value={printerName} aria-invalid={nameMissing}
                                                aria-describedby={nameMissing ? 'printer-name-problem' : undefined} onChange={(event) => setTypedName(event.currentTarget.value)} />
                                            {nameMissing && <p id="printer-name-problem" role="alert" className="mt-1 text-sm font-medium text-danger">{copy.batch.printerNameNeeded}</p>}
                                        </div>
                                        <div>
                                            <label htmlFor="printer-address" className="block font-medium text-ink">{copy.batch.printerAddress}</label>
                                            <input id="printer-address" type="text" maxLength={LIMITS.printerAddress} className={fieldControl} value={printerAddress}
                                                aria-describedby="printer-address-hint" onChange={(event) => setTypedAddress(event.currentTarget.value)} />
                                            <p id="printer-address-hint" className="mt-1 text-sm text-warning">{cleanText(printerAddress) === '' ? copy.batch.printerNoAddress : ''}</p>
                                        </div>
                                        <div className="grid gap-3 sm:grid-cols-2">
                                            <div className="min-w-0">
                                                <label htmlFor="printer-copies" className="block font-medium text-ink">{copy.batch.printerQuantity}</label>
                                                <input id="printer-copies" type="text" inputMode="numeric" maxLength={6} className={fieldControl} value={copies} aria-describedby="printer-copies-hint"
                                                    onChange={(event) => setCopies(event.currentTarget.value.replace(/[^0-9\u09e6-\u09ef]/g, ''))} />
                                            </div>
                                            <div className="min-w-0">
                                                <label htmlFor="printer-date" className="block font-medium text-ink">{copy.batch.printerDate}</label>
                                                <input id="printer-date" type="date" className={fieldControl} value={printDate} onChange={(event) => setPrintDate(event.currentTarget.value)} />
                                            </div>
                                        </div>
                                        <p id="printer-copies-hint" className="text-sm text-muted">{copy.batch.printerQuantityHint}</p>
                                    </>
                                ) : (
                                    <Notice tone="error">{copy.batch.printerOff}</Notice>
                                )}
                            </div>
                        </details>
                    </div>
                </Card>
            </div>

            <div className="min-w-0 xl:sticky xl:top-20 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:max-h-[calc(100vh-6rem)] xl:self-start xl:overflow-y-auto">
                <Card title={copy.batch.previewTitle}>
                    <figure className="min-w-0 space-y-2">
                        <figcaption className="text-sm text-muted">{batch.length > 0 ? copy.batch.previewFirst : forCandidate ? copy.candidate.previewSample : copy.batch.previewSample}</figcaption>
                        {forCandidate ? (
                            <CandidateSlip id="slip-preview" candidate={candidate} design={candidate.design} voter={batch[0] ?? previewVoter(lang)} lang={lang} date={date}
                                printer={printerFor(batch.length || slipsPerPage(candidate.design))} dpi={300} label={copy.batch.previewTitle} />
                        ) : (
                            <SlipPreview content={slipContent(batch[0] ?? sampleVoters(1)[0], lang, election, date, printerFor(batch.length || perSheet))} perSheet={perSheet} />
                        )}
                    </figure>
                    {!forCandidate && (
                        <div className="mt-3 space-y-1 text-sm text-muted">
                            <p>{copy.batch.size}: {digits(String(LAYOUTS[perSheet].width))} × {digits(String(LAYOUTS[perSheet].height))} {copy.batch.mm}</p>
                            <p>{copy.batch.sheets}</p>
                        </div>
                    )}
                </Card>
            </div>

            <div className="min-w-0 xl:col-start-1 xl:row-start-2">
                <Card title={copy.steps.print}>
                    <div className="space-y-5">
                        {forCandidate && (
                            <div className="space-y-2">
                                <p className="rounded-control border border-warning/30 bg-warning-tint px-3 py-2 text-warning">{copy.candidate.legal}</p>
                                <label className="flex min-h-11 cursor-pointer items-start gap-3 font-medium text-ink">
                                    <input id="candidate-approved" type="checkbox" className="mt-1 size-5 shrink-0" checked={approved} onChange={(event) => onApproved(event.currentTarget.checked)} />
                                    {copy.candidate.approval}
                                </label>
                                {!hasExtra && <Notice tone="neutral">{copy.candidate.noExtra}</Notice>}
                                {candidateMissing && <Notice tone="error">{copy.candidate.approvalNeeded}</Notice>}
                            </div>
                        )}
                        {nameMissing && <Notice tone="error">{copy.batch.printerNameNeeded}</Notice>}

                        <section aria-labelledby="area-title" className="space-y-3">
                            <h3 id="area-title" className={heading}>{copy.area.title}</h3>
                            {places.length === 1 ? (
                                <p className="font-medium text-ink wrap-anywhere">{placeLabel(places[0])}</p>
                            ) : (
                                <div className="max-w-xl">
                                    <label htmlFor="area-place" className="block font-semibold text-ink">{copy.area.place}</label>
                                    <select id="area-place" className={fieldControl} value={placeAt} onChange={(event) => { setPlaceAt(event.currentTarget.value); setAreaResult(null); }}>
                                        <option value="">{copy.area.choose}</option>
                                        {places.map((entry, index) => <option key={index} value={index}>{placeLabel(entry)}</option>)}
                                    </select>
                                </div>
                            )}
                            {parts.length === 1 && (
                                <Button variant="accent" className="w-full sm:w-auto" disabled={making || blocked} onClick={() => void makePart(0)}>
                                    {making ? copy.area.making : copy.batch.make + ' · ' + number.format(inPlace) + ' ' + copy.area.slips}
                                </Button>
                            )}
                            {parts.length > 1 && (
                                <div className="space-y-2">
                                    <p className="font-semibold text-ink">{number.format(inPlace)} {copy.area.people} · {number.format(parts.length)} {copy.area.parts}</p>
                                    <div className="flex flex-wrap gap-3">
                                        {parts.map((part, index) => (
                                            <Button key={index} disabled={making || blocked} onClick={() => void makePart(index)}>
                                                {making ? copy.area.making : copy.area.part + ' ' + number.format(index + 1) + ' · ' + number.format(part.length) + ' ' + copy.area.slips}
                                            </Button>
                                        ))}
                                    </div>
                                </div>
                            )}
                            {areaResult && <Notice tone={areaResult.problem ? 'error' : 'success'}>{areaResult.text}</Notice>}
                            <p className="text-sm text-muted">{copy.area.help}</p>
                        </section>

                        <section aria-labelledby="find-title" className={divided}>
                            <h3 id="find-title" className={heading}>{copy.find.title}</h3>
                            <div className="grid gap-3 sm:grid-cols-2">
                                {centreNames.length > 1 && (
                                    <div className="min-w-0">
                                        <label htmlFor="find-centre" className="block font-semibold text-ink">{copy.find.centre}</label>
                                        <select id="find-centre" className={fieldControl} value={centre} onChange={(event) => setCentre(event.currentTarget.value)}>
                                            <option value="">{copy.find.allCentres}</option>
                                            {centreNames.map((name) => <option key={name} value={name}>{name}</option>)}
                                        </select>
                                    </div>
                                )}
                                <div className="min-w-0">
                                    <label htmlFor="find-query" className="block font-semibold text-ink">{copy.find.query}</label>
                                    <input id="find-query" type="search" autoComplete="off" maxLength={120} className={fieldControl} value={query} aria-describedby="find-hint"
                                        onChange={(event) => setQuery(event.currentTarget.value)} />
                                </div>
                            </div>
                            <p id="find-hint" className="text-sm text-muted">{copy.find.hint}</p>
                            <div aria-live="polite" className="space-y-2">
                                {answer.kind === 'short' && <p className="text-muted">{copy.find.short}</p>}
                                {answer.kind === 'needCentre' && <p className="text-muted">{copy.find.needCentre}</p>}
                                {answer.kind === 'found' && answer.voters.length === 0 && <p className="text-muted">{copy.find.none}</p>}
                                {answer.kind === 'found' && answer.voters.length > 0 && (
                                    <ul className="divide-y divide-line rounded-control border border-line">
                                        {answer.voters.map((voter) => {
                                            const inBatch = batch.some((entry) => entry.voterNo === voter.voterNo);

                                            return (
                                                <li key={voter.voterNo} className="flex flex-wrap items-center justify-between gap-2 p-3">
                                                    <div className="min-w-0 wrap-anywhere">
                                                        <p className="font-semibold text-ink">{voter.name}</p>
                                                        <p className="text-sm text-muted">
                                                            {voter.serial && <>{copy.find.serial} {digits(voter.serial)} · </>}{copy.find.voterNo} {digits(voter.voterNo)} · {voter.centre}
                                                        </p>
                                                    </div>
                                                    {inBatch ? (
                                                        <p className="inline-flex min-h-11 items-center font-semibold text-success">✓ {copy.find.added}</p>
                                                    ) : (
                                                        <Button variant="secondary" disabled={batch.length >= LIMITS.batch} onClick={() => setBatch((current) => addToBatch(current, voter))}>{copy.find.add}</Button>
                                                    )}
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                                {answer.kind === 'found' && answer.more && <Notice tone="neutral">{copy.find.more}</Notice>}
                                {batch.length >= LIMITS.batch && <Notice tone="neutral">{copy.find.batchFull}</Notice>}
                            </div>
                        </section>

                        <section aria-labelledby="batch-title" className={divided}>
                            <h3 id="batch-title" className={heading}>{copy.batch.title}</h3>
                            {batch.length === 0 ? <p className="text-muted">{copy.batch.empty}</p> : (
                                <>
                                    <p className="font-semibold text-ink">{number.format(batch.length)} {copy.batch.count}</p>
                                    <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-control border border-line">
                                        {batch.map((voter) => (
                                            <li key={voter.voterNo} className="flex items-center justify-between gap-3 p-3">
                                                <span className="min-w-0 wrap-anywhere font-medium text-ink">{voter.name}</span>
                                                <Button variant="secondary" onClick={() => setBatch((current) => current.filter((entry) => entry.voterNo !== voter.voterNo))}>{copy.batch.remove}</Button>
                                            </li>
                                        ))}
                                    </ul>
                                    <div className="flex flex-wrap gap-3">
                                        <Button disabled={making || blocked} onClick={() => void make()}>{making ? copy.batch.making : copy.batch.make}</Button>
                                        <Button variant="secondary" disabled={making} onClick={() => setBatch([])}>{copy.batch.clear}</Button>
                                    </div>
                                </>
                            )}
                            {result && <Notice tone={result.problem ? 'error' : 'success'}>{result.text}</Notice>}
                        </section>

                        <p className="text-sm text-muted">{copy.batch.deleteAfter}</p>
                    </div>
                </Card>
            </div>
        </div>
    );
}
