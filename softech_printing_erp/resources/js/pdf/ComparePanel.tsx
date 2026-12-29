import { useEffect, useRef, useState } from 'react';
import FilePicker from '../layouts/FilePicker';
import { canvasBlob } from '../photo/canvas';
import { pageDiffers, pageWords, pixelDifference, textDiffers, wordDifference, type PageResult } from './compare';
import { pdfCopy } from './copy';
import { pdfLimits } from './pages';
import { createReader, releaseCanvas, type PdfReader } from './reader';
import { IconLabel } from '../layouts/ui';

const button = 'min-h-11 rounded-lg border border-slate-300 px-3 font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50 aria-pressed:border-blue-700 aria-pressed:bg-blue-50';

/** Both pages are drawn at the same size, at most about two million pixels. */
const DPI = 96;
const PIXELS = 2_000_000;
const CHANGES_SHOWN = 40;

type Failure = 'encrypted' | 'invalidPdf' | 'pageLimit' | 'compareTooLarge' | 'compareError';
type Pictures = { first: string | null; second: string | null; marked: string | null };
type Files = { first: File | null; second: File | null };

class CompareError extends Error {
    constructor(public readonly code: Failure, public readonly file: string) {
        super(code);
    }
}

/** The page on a white sheet of the given size, as RGBA bytes. */
function sheet(page: HTMLCanvasElement, width: number, height: number): { canvas: HTMLCanvasElement; pixels: Uint8ClampedArray } {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('canvas');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(page, 0, 0);

    return { canvas, pixels: ctx.getImageData(0, 0, width, height).data };
}

/** Draws a page of both files (null where a file has no such page) and, if both have it, marks what differs. */
async function drawPair(reader: PdfReader, files: { first: File; second: File }, counts: [number, number], number: number) {
    const first = number <= counts[0] ? await reader.draw(files.first, number - 1, 0, DPI, PIXELS) : null;
    const second = number <= counts[1] ? await reader.draw(files.second, number - 1, 0, DPI, PIXELS) : null;
    if (!first || !second) return { first: first?.canvas ?? null, second: second?.canvas ?? null, marked: null, share: 1, sizeDiffers: false };

    const width = Math.max(first.canvas.width, second.canvas.width);
    const height = Math.max(first.canvas.height, second.canvas.height);
    const a = sheet(first.canvas, width, height);
    const b = sheet(second.canvas, width, height);
    releaseCanvas(first.canvas);
    releaseCanvas(second.canvas);
    const difference = pixelDifference(a.pixels, b.pixels, width, height);
    const marked = document.createElement('canvas');
    marked.width = width;
    marked.height = height;
    marked.getContext('2d')?.putImageData(new ImageData(difference.image, width, height), 0, 0);

    return {
        first: a.canvas, second: b.canvas, marked, share: difference.changed / (width * height),
        sizeDiffers: Math.abs(first.width - second.width) > 1 || Math.abs(first.height - second.height) > 1,
    };
}

async function pictureUrl(canvas: HTMLCanvasElement | null): Promise<string | null> {
    if (!canvas) return null;
    try {
        return URL.createObjectURL(await canvasBlob(canvas, 'image/png', 1));
    } finally {
        releaseCanvas(canvas);
    }
}

export default function ComparePanel({ locale }: { locale: 'bn' | 'en' }) {
    const copy = pdfCopy[locale];
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const share = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { style: 'percent', maximumFractionDigits: 2 });
    const [files, setFiles] = useState<Files>({ first: null, second: null });
    const [progress, setProgress] = useState<{ page: number; pages: number } | null>(null);
    const [results, setResults] = useState<PageResult[] | null>(null);
    const [failure, setFailure] = useState<{ code: Failure; file: string } | null>(null);
    const [shown, setShown] = useState<number | null>(null);
    const [view, setView] = useState<'marked' | 'sides'>('marked');
    const [pictures, setPictures] = useState<Pictures | null>(null);
    const reading = useRef<PdfReader | null>(null);
    const session = useRef<{ reader: PdfReader; files: { first: File; second: File }; counts: [number, number] } | null>(null);
    const run = useRef(0);
    const busy = progress !== null;

    /** Stops whatever runs and frees the worker that holds the files. */
    function stop() {
        run.current++;
        void reading.current?.close();
        reading.current = null;
        session.current = null;
    }

    function clear() {
        stop();
        setProgress(null);
        setResults(null);
        setFailure(null);
        setShown(null);
        setPictures(null);
    }

    useEffect(() => {
        const leave = () => {
            clear();
            setFiles({ first: null, second: null });
        };
        window.addEventListener('pagehide', leave);
        return () => {
            window.removeEventListener('pagehide', leave);
            stop();
        };
    }, []);

    // The pictures of the shown page are drawn when it is chosen, and freed when another is.
    useEffect(() => {
        const open = session.current;
        if (shown === null || !open) return;
        let stopped = false;
        let made: Pictures | null = null;
        const free = () => Object.values(made ?? {}).forEach((url) => url && URL.revokeObjectURL(url));
        setPictures(null);
        async function show() {
            const pair = await drawPair(open!.reader, open!.files, open!.counts, shown!);
            made = { first: await pictureUrl(pair.first), second: await pictureUrl(pair.second), marked: await pictureUrl(pair.marked) };
            if (stopped) free();
            else setPictures(made);
        }
        // A file cleared while its page was being drawn is not a failure.
        show().catch(() => { if (!stopped && session.current === open) setFailure({ code: 'compareError', file: '' }); });

        return () => {
            stopped = true;
            free();
        };
    }, [shown, results]);

    async function openFile(reader: PdfReader, file: File): Promise<number> {
        if (file.size > pdfLimits.pdfBytes) throw new CompareError('compareTooLarge', file.name);
        if (!(await file.slice(0, 1024).text()).includes('%PDF-')) throw new CompareError('invalidPdf', file.name);
        try {
            const count = await reader.count(file);
            if (count > pdfLimits.pages) throw new CompareError('pageLimit', file.name);

            return count;
        } catch (error) {
            if (error instanceof CompareError) throw error;
            throw new CompareError(error instanceof Error && error.name === 'PasswordException' ? 'encrypted' : 'invalidPdf', file.name);
        }
    }

    async function compare() {
        const { first, second } = files;
        if (!first || !second || busy) return;
        clear();
        const current = run.current;
        const stopped = () => current !== run.current;
        setProgress({ page: 0, pages: 0 });
        try {
            const reader = await createReader();
            if (stopped()) return void reader.close();
            reading.current = reader;
            const counts: [number, number] = [await openFile(reader, first), await openFile(reader, second)];
            const pages = Math.max(...counts);
            session.current = { reader, files: { first, second }, counts };
            const found: PageResult[] = [];
            for (let number = 1; number <= pages; number++) {
                if (stopped()) return;
                setProgress({ page: number, pages });
                const before = number <= counts[0] ? pageWords(await reader.lines(first, number - 1)) : null;
                const after = number <= counts[1] ? pageWords(await reader.lines(second, number - 1)) : null;
                const only = before && after ? null : before ? 'first' : 'second';
                let changedShare = 1;
                let sizeDiffers = false;
                if (!only) {
                    const pair = await drawPair(reader, { first, second }, counts, number);
                    ({ share: changedShare, sizeDiffers } = pair);
                    for (const canvas of [pair.first, pair.second, pair.marked]) if (canvas) releaseCanvas(canvas);
                }
                found.push({
                    number, only, changedShare, sizeDiffers,
                    text: before && after ? wordDifference(before, after) : null,
                    hasText: (before?.length ?? 0) + (after?.length ?? 0) > 0,
                });
            }
            if (stopped()) return;
            setResults(found);
            setShown(found.find(pageDiffers)?.number ?? null);
            setProgress(null);
        } catch (error) {
            if (stopped()) return;
            stop();
            setFailure(error instanceof CompareError ? { code: error.code, file: error.file } : { code: 'compareError', file: '' });
            setProgress(null);
        }
    }

    const differing = results?.filter(pageDiffers) ?? [];
    const page = results?.find((result) => result.number === shown) ?? null;

    function summary(result: PageResult): string {
        if (result.only) return result.only === 'first' ? copy.onlyFirst : copy.onlySecond;

        return [
            textDiffers(result) ? copy.textDiffers : '',
            result.changedShare > 0 ? copy.looksDifferent : '',
            result.sizeDiffers ? copy.sizeDiffers : '',
            result.text === null ? copy.textTooLong : '',
        ].filter(Boolean).join(' · ');
    }

    function picture(url: string | null, label: string) {
        return url && <figure className="min-w-0">
            <figcaption className="mb-1 text-sm font-medium text-slate-800">{label}</figcaption>
            <img src={url} alt={label + ' · ' + copy.pagePreview + ' ' + numbers.format(shown ?? 0)} className="h-auto w-full border border-slate-300" />
        </figure>;
    }

    return (
        <section aria-labelledby="pdf-compare" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            <h2 id="pdf-compare" className="text-lg font-semibold text-slate-950">{copy.compare}</h2>
            <p id="pdf-compare-note" className="text-sm text-slate-700">{copy.compareNote}</p>
            <div className="grid gap-3 sm:grid-cols-2">
                {(['first', 'second'] as const).map((side) => <div key={side} className="min-w-0 space-y-1">
                    <label className="block font-semibold text-slate-900" htmlFor={'pdf-compare-' + side}>{side === 'first' ? copy.firstFile : copy.secondFile}</label>
                    <FilePicker id={'pdf-compare-' + side} names={files[side] ? [files[side].name] : []} accept=".pdf,application/pdf" describedBy="pdf-compare-note" disabled={busy}
                        onChange={(event) => {
                            const file = event.currentTarget.files?.[0] ?? null;
                            event.currentTarget.value = '';
                            if (!file) return;
                            clear();
                            setFiles((current) => ({ ...current, [side]: file }));
                        }} />
                </div>)}
            </div>
            <div className="flex flex-wrap gap-2">
                <button id="pdf-compare-run" type="button" className={button} disabled={busy || !files.first || !files.second} onClick={() => void compare()}><IconLabel icon="search">{copy.compareRun}</IconLabel></button>
                {(files.first || files.second) && <button type="button" className={button}
                    onClick={() => { clear(); setFiles({ first: null, second: null }); }}><IconLabel icon="close">{copy.compareClear}</IconLabel></button>}
            </div>
            <p role="status" className="text-sm text-slate-700">
                {progress ? copy.comparing + (progress.pages ? ' ' + numbers.format(progress.page) + ' / ' + numbers.format(progress.pages) : '')
                    : results ? copy.comparedPages + ': ' + numbers.format(results.length) + ' · '
                        + (differing.length ? copy.differingPages + ': ' + numbers.format(differing.length) : copy.noDifference) : ''}
            </p>
            {failure && <p role="alert" className="text-sm text-red-800 wrap-anywhere">{failure.file && <><bdi>{failure.file}</bdi> · </>}{copy[failure.code]}</p>}

            {differing.length > 0 && <ul aria-label={copy.differingPages} className="flex flex-wrap gap-2">
                {differing.map((result) => <li key={result.number}>
                    <button type="button" className={button + ' py-1 text-start'} aria-pressed={result.number === shown} onClick={() => setShown(result.number)}>
                        <span className="block">{copy.sheet} {numbers.format(result.number)}</span>
                        <span className="block text-sm font-normal">{summary(result)}</span>
                    </button>
                </li>)}
            </ul>}

            {page && <div id="pdf-compare-page" className="space-y-3 border-t border-slate-200 pt-3">
                <h3 className="font-semibold text-slate-900">{copy.sheet} {numbers.format(page.number)} · {summary(page)}</h3>
                {!page.only && <div role="group" aria-label={copy.view} className="flex flex-wrap items-center gap-2">
                    <button type="button" className={button} aria-pressed={view === 'marked'} onClick={() => setView('marked')}><IconLabel icon="eye">{copy.marked}</IconLabel></button>
                    <button type="button" className={button} aria-pressed={view === 'sides'} onClick={() => setView('sides')}><IconLabel icon="board">{copy.sideBySide}</IconLabel></button>
                    <span className="text-sm text-slate-700">{copy.changedArea}: {share.format(page.changedShare)}</span>
                </div>}
                {!pictures && <p className="text-sm text-slate-700">{copy.loadingPage}</p>}
                {pictures && (page.only
                    ? <div className="max-w-xl">{picture(pictures.first ?? pictures.second, page.only === 'first' ? copy.firstFile : copy.secondFile)}</div>
                    : view === 'marked'
                        ? <div className="max-w-2xl space-y-2"><p className="text-sm text-slate-700">{copy.markedKey}</p>{picture(pictures.marked, copy.marked)}</div>
                        : <div className="grid gap-3 sm:grid-cols-2">{picture(pictures.first, copy.firstFile)}{picture(pictures.second, copy.secondFile)}</div>)}

                {!page.only && <div className="space-y-2">
                    <h4 className="font-semibold text-slate-900">{copy.textChanges}</h4>
                    {!page.hasText ? <p className="text-sm text-slate-700">{copy.noPageText}</p>
                        : page.text === null ? <p className="text-sm text-slate-700">{copy.textTooLong}</p>
                            : !textDiffers(page) ? <p className="text-sm text-slate-700">{copy.sameText}</p>
                                : <ul className="space-y-2">
                                    {page.text.changes.slice(0, CHANGES_SHOWN).map((change, index) => <li key={index} className="rounded-lg border border-slate-200 p-2 text-sm wrap-anywhere">
                                        <span className="text-slate-600">…{change.before.join(' ')} </span>
                                        {change.removed.length > 0 && <del className="rounded bg-red-100 px-1 text-red-900 no-underline"><span className="font-semibold">{copy.removed}: </span><span className="line-through">{change.removed.join(' ')}</span></del>}{' '}
                                        {change.added.length > 0 && <ins className="rounded bg-blue-100 px-1 text-blue-900 no-underline"><span className="font-semibold">{copy.added}: </span>{change.added.join(' ')}</ins>}{' '}
                                        <span className="text-slate-600">{change.after.join(' ')}…</span>
                                    </li>)}
                                    {page.text.changes.length > CHANGES_SHOWN && <li className="text-sm text-slate-700">{copy.moreChanges}: {numbers.format(page.text.changes.length - CHANGES_SHOWN)}</li>}
                                </ul>}
                </div>}
            </div>}
        </section>
    );
}
