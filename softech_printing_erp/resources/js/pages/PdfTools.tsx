import { Head, Link, usePage } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import { LanguageSwitch, primaryButton, textLink, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import { pdfCopy } from '../pdf/copy';
import { finishPdf, type CompressLevel, type FinishOptions, type FinishResult, type NumberPosition, type WatermarkStrength } from '../pdf/finish';
import { exportPdf, loadImageEntry, loadPdfEntries, PdfInputError, pdfLimits, type PageEntry, type PdfIssue } from '../pdf/pages';
import { downloadPhoto } from '../photo/exports';
import { LocalImageError } from '../photo/localImage';

const button = 'min-h-11 rounded-lg border border-slate-300 px-3 font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';
const control = 'mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-900';
type Issue = { name: string; reason: PdfIssue };

function formatBytes(bytes: number, locale: 'bn' | 'en'): string {
    const format = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { maximumFractionDigits: 1 });

    return bytes >= 1_000_000 ? format.format(bytes / 1_000_000) + ' MB' : format.format(Math.max(0.1, bytes / 1000)) + ' KB';
}

function ImageThumbnail({ blob, rotation }: { blob: Blob; rotation: number }) {
    const [url, setUrl] = useState('');
    useEffect(() => {
        const preview = URL.createObjectURL(blob);
        setUrl(preview);
        return () => URL.revokeObjectURL(preview);
    }, [blob]);

    return <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-md border border-slate-200 bg-slate-50">
        {url && <img src={url} alt="" className="size-14 object-contain" style={{ transform: 'rotate(' + rotation + 'deg)' }} />}
    </div>;
}

export default function PdfTools({ shop }: { shop: { name_bn: string; name_en: string | null } | null }) {
    const { locale, links } = usePage<SharedProps>().props;
    const copy = pdfCopy[locale];
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const [pages, setPages] = useState<PageEntry[]>([]);
    const [issues, setIssues] = useState<Issue[]>([]);
    const [activity, setActivity] = useState<'reading' | 'exporting' | null>(null);
    const [notice, setNotice] = useState<'downloaded' | 'exportError' | null>(null);
    const [watermarkOn, setWatermarkOn] = useState(false);
    const [watermarkText, setWatermarkText] = useState('');
    const [strength, setStrength] = useState<WatermarkStrength>('medium');
    const [numbersOn, setNumbersOn] = useState(false);
    const [position, setPosition] = useState<NumberPosition>('center');
    const [withTotal, setWithTotal] = useState(false);
    const [compress, setCompress] = useState<CompressLevel>('none');
    const [result, setResult] = useState<FinishResult | null>(null);
    const nextId = useRef(1);
    const operation = useRef(0);
    const leave = useDraftConfirmation(pages.length > 0 || activity === 'reading', copy.leave);
    const selected = pages.filter((page) => page.included);
    const busy = activity !== null;

    const watermarkMissing = watermarkOn && watermarkText.trim() === '';

    function reset() {
        operation.current++;
        setPages([]);
        setResult(null);
        setIssues([]);
        setActivity(null);
        setNotice(null);
    }

    useEffect(() => {
        window.addEventListener('pagehide', reset);
        return () => {
            operation.current++;
            window.removeEventListener('pagehide', reset);
        };
    }, []);

    async function add(files: File[]) {
        if (!files.length || busy) return;
        const current = ++operation.current;
        setActivity('reading');
        setNotice(null);
        setIssues([]);
        const added: PageEntry[] = [];
        const failures: Issue[] = [];
        const sources = new Set(pages.flatMap((page) => page.kind === 'pdf' ? [page.source] : []));
        let pdfBytes = [...sources].reduce((total, source) => total + source.bytes, 0);
        let imageCount = pages.filter((page) => page.kind === 'image').length;

        for (const file of files) {
            const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
            try {
                if (pages.length + added.length >= pdfLimits.pages) throw new PdfInputError('pageLimit');
                if (isPdf) {
                    if (pdfBytes + file.size > pdfLimits.pdfBytes) throw new PdfInputError('pdfLimit');
                    const imported = await loadPdfEntries(file, nextId.current, pdfLimits.pages - pages.length - added.length);
                    if (current !== operation.current) return;
                    added.push(...imported);
                    nextId.current += imported.length;
                    pdfBytes += file.size;
                } else {
                    if (imageCount >= pdfLimits.images) throw new PdfInputError('imageLimit');
                    const imported = await loadImageEntry(file, nextId.current);
                    if (current !== operation.current) return;
                    added.push(imported);
                    nextId.current++;
                    imageCount++;
                }
            } catch (error) {
                if (current !== operation.current) return;
                const reason = error instanceof PdfInputError || error instanceof LocalImageError
                    ? error.code : isPdf ? 'invalidPdf' : 'invalidImage';
                failures.push({ name: file.name, reason });
            }
        }

        setPages([...pages, ...added]);
        setIssues(failures);
        setActivity(null);
    }

    function update(id: number, changes: Partial<Pick<PageEntry, 'included' | 'rotation'>>) {
        setPages((current) => current.map((page) => page.id === id ? { ...page, ...changes } : page));
        setNotice(null);
    }

    function move(from: number, to: number) {
        setPages((current) => {
            const next = [...current];
            [next[from], next[to]] = [next[to], next[from]];
            return next;
        });
        setNotice(null);
    }

    function selectAll(included: boolean) {
        setPages((current) => current.map((page) => ({ ...page, included })));
        setNotice(null);
    }

    async function download() {
        if (!selected.length || busy || watermarkMissing) return;
        const current = ++operation.current;
        setNotice(null);
        setResult(null);
        setActivity('exporting');
        try {
            const options: FinishOptions = {
                watermark: watermarkOn ? { text: watermarkText.trim(), strength } : null,
                numbers: numbersOn ? { position, withTotal, locale } : null,
                compress,
            };
            const finished = await finishPdf(await exportPdf(selected), options);
            if (current !== operation.current) return;
            downloadPhoto(finished.blob, selected.every((entry) => entry.kind === 'image') ? 'images-a4.pdf' : 'selected-pages.pdf');
            setResult(compress !== 'none' ? finished : null);
            setNotice('downloaded');
        } catch {
            if (current === operation.current) setNotice('exportError');
        } finally {
            if (current === operation.current) setActivity(null);
        }
    }

    return (
        <>
            <Head title={copy.title} />
            <header className="border-b border-slate-200 bg-white">
                <nav className="mx-auto flex min-h-17 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
                    {shop ? <Link href={links.dashboard} onBefore={leave} className={textLink}>{copy.workspace}</Link> : <a href={links.home} className={textLink}>{copy.home}</a>}
                    <LanguageSwitch />
                </nav>
            </header>
            <main className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6 lg:py-9">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{copy.title}</h1>
                    {shop && <p className="mt-1 font-medium text-blue-900">{locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn}</p>}
                    <p className="mt-2 text-slate-700">{copy.privacy}</p>
                </div>
                <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                    <label className="block font-semibold text-slate-900" htmlFor="pdf-files">{copy.add}</label>
                    <input id="pdf-files" multiple type="file" accept=".pdf,application/pdf,.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                        aria-describedby="pdf-limits" disabled={busy}
                        className="block min-h-11 max-w-full text-sm text-slate-700 file:me-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-3 file:font-semibold file:text-blue-800"
                        onChange={(event) => {
                            const files = Array.from(event.currentTarget.files ?? []);
                            event.currentTarget.value = '';
                            void add(files);
                        }} />
                    <p id="pdf-limits" className="text-sm text-slate-600">{copy.limits}</p>
                    {issues.length > 0 && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">
                        <p className="font-semibold">{copy.failedFiles}</p>
                        <ul className="mt-1 list-disc space-y-1 ps-5">
                            {issues.map(({ name, reason }, index) => <li key={index} className="wrap-anywhere"><bdi>{name}</bdi> · {copy[reason]}</li>)}
                        </ul>
                    </div>}
                    {(pages.length > 0 || busy) && <button type="button" className={button} onClick={() => {
                        if (window.confirm(copy.confirm)) reset();
                    }}>{copy.clear}</button>}
                </section>

                {!pages.length && !busy && <p className="text-slate-600">{copy.empty}</p>}
                {pages.length > 0 && <section aria-labelledby="pdf-page-list" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                    <h2 id="pdf-page-list" className="text-lg font-semibold text-slate-950">{copy.pages}</h2>
                    {pages.some((page) => page.kind === 'pdf') && <p className="text-sm text-slate-600">{copy.split}</p>}
                    {pages.some((page) => page.kind === 'image') && <p className="text-sm text-slate-600">{copy.imageNote}</p>}
                    <div className="flex flex-wrap items-center gap-2">
                        <button type="button" className={button} disabled={busy || selected.length === pages.length} onClick={() => selectAll(true)}>{copy.chooseAll}</button>
                        <button type="button" className={button} disabled={busy || !selected.length} onClick={() => selectAll(false)}>{copy.chooseNone}</button>
                    </div>
                    <ol className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                        {pages.map((page, index) => {
                            const position = numbers.format(index + 1);
                            const rotation = (((page.kind === 'pdf' ? page.originalRotation : 0) + page.rotation) % 360 + 360) % 360;
                            return <li key={page.id} className="flex flex-wrap items-center gap-3 p-3">
                                <div className="flex min-w-0 grow basis-56 items-center gap-3">
                                    <span className="w-8 shrink-0 text-center font-semibold tabular-nums text-slate-700">{position}</span>
                                    {page.kind === 'image' && <ImageThumbnail blob={page.thumbnail} rotation={rotation} />}
                                    <div className="min-w-0">
                                        <p className="wrap-anywhere font-semibold text-slate-900"><bdi>{page.name}</bdi></p>
                                        <p className="text-sm text-slate-600">
                                            {page.kind === 'pdf' ? copy.page + ' ' + numbers.format(page.index + 1) : 'A4'} · {numbers.format(rotation)}°
                                        </p>
                                    </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <label className="inline-flex min-h-11 items-center gap-2 pe-2 text-sm">
                                        <input type="checkbox" checked={page.included} disabled={busy}
                                            aria-label={copy.include + ' · ' + position}
                                            className="size-5 accent-blue-700"
                                            onChange={(event) => update(page.id, { included: event.currentTarget.checked })} />
                                        {copy.include}
                                    </label>
                                    <button type="button" disabled={busy || index === 0} className={button} aria-label={copy.up + ' · ' + position}
                                        onClick={() => move(index, index - 1)}>{copy.up}</button>
                                    <button type="button" disabled={busy || index === pages.length - 1} className={button} aria-label={copy.down + ' · ' + position}
                                        onClick={() => move(index, index + 1)}>{copy.down}</button>
                                    <button type="button" disabled={busy} className={button} aria-label={copy.rotate + ' · ' + position}
                                        onClick={() => update(page.id, { rotation: (page.rotation + 90) % 360 })}>{copy.rotate}</button>
                                    <button type="button" disabled={busy} className={button} aria-label={copy.remove + ' · ' + position}
                                        onClick={() => {
                                            setPages((current) => current.filter((entry) => entry.id !== page.id));
                                            setNotice(null);
                                        }}>{copy.remove}</button>
                                </div>
                            </li>;
                        })}
                    </ol>
                    <fieldset disabled={busy} className="min-w-0 space-y-3 rounded-xl border border-slate-200 p-3">
                        <legend className="px-1 font-semibold text-slate-900">{copy.finishing}</legend>
                        <label className="flex min-h-11 items-center gap-2 font-medium">
                            <input id="pdf-watermark" type="checkbox" className="size-5 accent-blue-700" checked={watermarkOn}
                                onChange={(event) => { setWatermarkOn(event.target.checked); setNotice(null); }} />{copy.watermark}
                        </label>
                        {watermarkOn && <div className="grid gap-3 sm:grid-cols-2">
                            <label className="block text-sm font-medium">{copy.watermarkText}
                                <input id="pdf-watermark-text" className={control} maxLength={40} value={watermarkText} aria-invalid={watermarkMissing}
                                    onChange={(event) => { setWatermarkText(event.target.value); setNotice(null); }} />
                            </label>
                            <label className="block text-sm font-medium">{copy.watermarkStrength}
                                <select id="pdf-watermark-strength" className={control} value={strength} onChange={(event) => setStrength(event.target.value as WatermarkStrength)}>
                                    <option value="light">{copy.light}</option><option value="medium">{copy.medium}</option><option value="strong">{copy.strong}</option>
                                </select>
                            </label>
                            {watermarkMissing && <p id="pdf-watermark-error" role="alert" className="text-sm text-red-800 sm:col-span-2">{copy.watermarkEmpty}</p>}
                        </div>}
                        <label className="flex min-h-11 items-center gap-2 font-medium">
                            <input id="pdf-numbers" type="checkbox" className="size-5 accent-blue-700" checked={numbersOn}
                                onChange={(event) => { setNumbersOn(event.target.checked); setNotice(null); }} />{copy.numbers}
                        </label>
                        {numbersOn && <div className="grid gap-3 sm:grid-cols-2">
                            <label className="block text-sm font-medium">{copy.numberPosition}
                                <select id="pdf-number-position" className={control} value={position} onChange={(event) => setPosition(event.target.value as NumberPosition)}>
                                    <option value="left">{copy.left}</option><option value="center">{copy.center}</option><option value="right">{copy.right}</option>
                                </select>
                            </label>
                            <label className="flex min-h-11 items-center gap-2 self-end text-sm font-medium">
                                <input id="pdf-number-total" type="checkbox" className="size-5 accent-blue-700" checked={withTotal} onChange={(event) => setWithTotal(event.target.checked)} />{copy.numberTotal}
                            </label>
                        </div>}
                        <label className="block font-medium">{copy.compress}
                            <select id="pdf-compress" className={control} value={compress} onChange={(event) => { setCompress(event.target.value as CompressLevel); setNotice(null); }}>
                                <option value="none">{copy.compressNone}</option><option value="medium">{copy.compressMedium}</option><option value="strong">{copy.compressStrong}</option>
                            </select>
                        </label>
                        {compress !== 'none' && <p className="text-sm text-slate-700">{copy.compressHint}</p>}
                        {(watermarkOn || numbersOn) && <p className="text-sm text-slate-700">{copy.finishingNote}</p>}
                    </fieldset>
                    <div className="flex flex-wrap items-center gap-3">
                        <button type="button" className={primaryButton} disabled={busy || !selected.length || watermarkMissing} onClick={() => void download()}>{copy.download}</button>
                        <p aria-live="polite" className="text-sm text-slate-700">{copy.selection} · {numbers.format(selected.length)} / {numbers.format(pages.length)}</p>
                    </div>
                </section>}
                <p role="status" className="text-sm text-slate-700">{activity ? copy[activity] : notice === 'downloaded' ? copy.downloaded : ''}</p>
                {notice === 'exportError' && <p role="alert" className="text-sm text-red-800">{copy.exportError}</p>}
                {result && <p id="pdf-size-result" role="status" className="text-sm font-medium text-slate-800">
                    {copy.sizeResult} · {copy.sizeBefore}: {formatBytes(result.before, locale)} → {copy.sizeAfter}: {formatBytes(result.after, locale)}
                    {result.recompressed > 0 ? ' · ' + copy.compressedCount + ': ' + numbers.format(result.recompressed) : ' · ' + copy.compressNothing}
                </p>}
            </main>
        </>
    );
}
