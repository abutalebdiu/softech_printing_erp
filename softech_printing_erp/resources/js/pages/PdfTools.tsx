import { usePage } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import { primaryButton, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import ToolFrame from '../layouts/ToolFrame';
import ToolSteps from '../layouts/ToolSteps';
import { PanelTabs } from '../layouts/page';
import ComparePanel from '../pdf/ComparePanel';
import { pdfCopy } from '../pdf/copy';
import { docx, xlsx, zipParts } from '../pdf/office';
import { finishPdf, type CompressLevel, type FinishOptions, type FinishResult, type NumberPosition, type WatermarkStrength } from '../pdf/finish';
import { pagePictures, redactedPdfs, type Boxes } from '../pdf/output';
import OutputPreview, { fileTone } from '../pdf/OutputPreview';
import PageCard, { type Tone } from '../pdf/PageCard';
import { PageViewer, usePageThumbnails } from '../pdf/PagePreview';
import { exportPdf, loadImageEntry, loadPdfEntries, PdfInputError, pdfLimits, type PageEntry, type PdfIssue } from '../pdf/pages';
import { PICTURE_BYTES, type PictureFormat, type PictureQuality } from '../pdf/pictures';
import RedactEditor from '../pdf/RedactEditor';
import { parseRanges, splitParts, type SplitMode } from '../pdf/split';
import { paragraphs, tableRows } from '../pdf/textLayout';
import { readTextPages } from '../pdf/textRead';
import { downloadPhoto } from '../photo/exports';
import { LocalImageError } from '../photo/localImage';
import { askConfirm } from '../layouts/confirm';
import FilePicker from '../layouts/FilePicker';
import { Dialog, IconLabel } from '../layouts/ui';
import PageTitle from '../layouts/PageTitle';

const button = 'min-h-11 rounded-lg border border-slate-300 px-3 font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';
const control = 'mt-1 min-h-11 w-full rounded-lg border border-field bg-white px-3 text-slate-900';
type Issue = { name: string; reason: PdfIssue };

const plain: Tone = { chip: 'bg-slate-600', edge: 'border-slate-200' };

function formatBytes(bytes: number, locale: 'bn' | 'en'): string {
    const format = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { maximumFractionDigits: 1 });

    return bytes >= 1_000_000 ? format.format(bytes / 1_000_000) + ' MB' : format.format(Math.max(0.1, bytes / 1000)) + ' KB';
}

export default function PdfTools({ shop }: { shop: { name_bn: string; name_en: string | null } | null }) {
    const { locale, shopMenu } = usePage<SharedProps>().props;
    const copy = pdfCopy[locale];
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const [view, setView] = useState<'arrange' | 'compare'>('arrange');
    const [tool, setTool] = useState<'output' | 'finishing' | 'pictures' | 'office'>('output');
    const [pages, setPages] = useState<PageEntry[]>([]);
    const [issues, setIssues] = useState<Issue[]>([]);
    const [activity, setActivity] = useState<'reading' | 'exporting' | 'splitting' | 'converting' | 'redacting' | 'picturing' | null>(null);
    const [notice, setNotice] = useState<'downloaded' | 'exportError' | 'converted' | 'noText' | 'convertError'
        | 'redactError' | 'picturesDone' | 'picturesTooLarge' | 'picturesError' | 'splitDone' | 'splitTooLarge' | null>(null);
    const [skipped, setSkipped] = useState(0);
    const [reduced, setReduced] = useState(0);
    const [working, setWorking] = useState(0);
    const [total, setTotal] = useState(0);
    const [mode, setMode] = useState<SplitMode>('one');
    const [ranges, setRanges] = useState('');
    const [viewing, setViewing] = useState<number | null>(null);
    const [boxes, setBoxes] = useState<Boxes>({});
    const [editing, setEditing] = useState<number | null>(null);
    const [pictureFormat, setPictureFormat] = useState<PictureFormat>('jpg');
    const [quality, setQuality] = useState<PictureQuality>('print');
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
    useDraftConfirmation(pages.length > 0 || activity === 'reading', copy.leave);
    const selected = pages.filter((page) => page.included);
    const busy = activity !== null;
    // A box anywhere in the list, also on a page left out, means the download is made of page pictures: copying pages
    // of the same file could otherwise carry parts of the covered page along.
    const redacting = pages.some((page) => boxes[page.id]?.length);

    const watermarkMissing = watermarkOn && watermarkText.trim() === '';
    const thumbnails = usePageThumbnails(pages);
    const viewed = pages.findIndex((page) => page.id === viewing);
    const edited = pages.findIndex((page) => page.id === editing);
    const pageRanges = mode === 'ranges' ? parseRanges(ranges, pages.length) : null;
    // A blacked-out file takes no name from the source, which may itself say too much.
    const oneName = redacting ? 'redacted.pdf' : selected.every((entry) => entry.kind === 'image') ? 'images-a4.pdf' : 'selected-pages.pdf';
    const parts = splitParts(mode, pages.map((page) => page.included), pageRanges, oneName);

    function reset() {
        operation.current++;
        setPages([]);
        setBoxes({});
        setEditing(null);
        setViewing(null);
        setRanges('');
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
        setTotal(0);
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
        if (!parts.length || busy || watermarkMissing) return;
        const current = ++operation.current;
        const stopped = () => current !== operation.current;
        const redacted = redacting;
        const several = parts.length > 1;
        const groups = parts.map((part) => part.places.map((place) => pages[place - 1]));
        setNotice(null);
        setResult(null);
        setWorking(0);
        setTotal(redacted ? groups.flat().length : several ? parts.length : 0);
        setActivity(redacted ? 'redacting' : several ? 'splitting' : 'exporting');
        try {
            const options: FinishOptions = {
                watermark: watermarkOn ? { text: watermarkText.trim(), strength } : null,
                numbers: numbersOn ? { position, withTotal, locale } : null,
                compress,
            };
            const drawn = redacted ? await redactedPdfs(groups, boxes, setWorking, stopped) : null;
            if (redacted && !drawn) return;
            const made: FinishResult[] = [];
            let bytes = 0;
            for (const [at, group] of groups.entries()) {
                if (stopped()) return;
                if (!redacted && several) setWorking(at + 1);
                const finished = await finishPdf(drawn ? drawn[at] : await exportPdf(group), options);
                bytes += finished.blob.size;
                if (several && bytes > PICTURE_BYTES) {
                    setNotice('splitTooLarge');
                    return;
                }
                made.push(finished);
            }
            if (stopped()) return;
            if (several) {
                const files = await Promise.all(made.map(async (file, at) => ({ name: parts[at].name, data: new Uint8Array(await file.blob.arrayBuffer()) })));
                if (stopped()) return;
                downloadPhoto(new Blob(zipParts(files), { type: 'application/zip' }), 'split-pages.zip');
            } else {
                downloadPhoto(made[0].blob, parts[0].name);
            }
            const sum = (key: 'before' | 'after' | 'recompressed') => made.reduce((all, file) => all + file[key], 0);
            setResult(compress === 'none' ? null : { ...made[0], before: sum('before'), after: sum('after'), recompressed: sum('recompressed') });
            setNotice(several ? 'splitDone' : 'downloaded');
        } catch {
            if (!stopped()) setNotice(redacted ? 'redactError' : 'exportError');
        } finally {
            if (!stopped()) setActivity(null);
        }
    }

    async function toPictures() {
        if (!selected.length || busy) return;
        const current = ++operation.current;
        setNotice(null);
        setResult(null);
        setWorking(0);
        setTotal(selected.length);
        setActivity('picturing');
        try {
            const made = await pagePictures(selected, boxes, pictureFormat, quality, setWorking, () => current !== operation.current);
            if (!made || current !== operation.current) return;
            if (made === 'tooLarge') {
                setNotice('picturesTooLarge');
                return;
            }
            const type = pictureFormat === 'png' ? 'image/png' : 'image/jpeg';
            if (made.files.length === 1) downloadPhoto(new Blob([made.files[0].data], { type }), 'pdf-page.' + pictureFormat);
            else downloadPhoto(new Blob(zipParts(made.files), { type: 'application/zip' }), 'pdf-pages.zip');
            setReduced(made.reduced);
            setNotice('picturesDone');
        } catch {
            if (current === operation.current) setNotice('picturesError');
        } finally {
            if (current === operation.current) setActivity(null);
        }
    }

    /** What one card says about its page: the file or files it goes into. */
    function fate(page: PageEntry, place: number): { tag: string; tone: Tone; faded: boolean } {
        if (!page.included) return { tag: copy.leftOut, tone: plain, faded: true };
        const into = parts.flatMap((part, at) => part.places.includes(place) ? [{ name: part.name, at }] : []);
        if (!into.length) return { tag: parts.length ? copy.noFile : '', tone: plain, faded: parts.length > 0 };
        if (mode !== 'one') return { tag: into.map((file) => file.name).join(', '), tone: fileTone(into[0].at), faded: false };

        return { tag: copy.inPdf + ' ' + numbers.format(parts[0].places.indexOf(place) + 1), tone: { chip: 'bg-blue-700', edge: 'border-slate-200' }, faded: false };
    }

    function removePage(id: number) {
        setPages((current) => current.filter((entry) => entry.id !== id));
        setBoxes(({ [id]: _removed, ...rest }) => rest);
        setNotice(null);
    }

    function changeBoxes(id: number, next: Boxes[number]) {
        setBoxes((current) => ({ ...current, [id]: next }));
        setNotice(null);
    }

    async function convert(format: 'docx' | 'xlsx') {
        // Word and Excel read the source text, which would include what the boxes cover.
        if (!selected.length || busy || redacting) return;
        const current = ++operation.current;
        setNotice(null);
        setResult(null);
        setTotal(0);
        setActivity('converting');
        try {
            const sources = selected.map((entry) => entry.kind === 'pdf' ? { file: entry.source.file, index: entry.index, rotation: entry.rotation } : null);
            const read = await readTextPages(sources, () => current !== operation.current);
            if (current !== operation.current) return;
            // Sheets are named after the place of the page in the selection, so a left-out page shows as a gap.
            const found = read.map((lines, index) => ({ lines, number: index + 1 })).filter((page) => page.lines.length > 0);
            if (!found.length) {
                setNotice('noText');
                return;
            }
            const bytes = format === 'docx'
                ? docx(found.map((page) => paragraphs(page.lines)))
                : xlsx(found.map((page) => ({ name: copy.sheet + ' ' + page.number, rows: tableRows(page.lines) })));
            const type = format === 'docx' ? 'wordprocessingml.document' : 'spreadsheetml.sheet';
            downloadPhoto(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.' + type }), 'pdf-text.' + format);
            setSkipped(read.length - found.length);
            setNotice('converted');
        } catch {
            if (current === operation.current) setNotice('convertError');
        } finally {
            if (current === operation.current) setActivity(null);
        }
    }

    const messages = <>
        <p role="status" className="text-sm text-slate-700 empty:hidden">{activity
            ? copy[activity] + (working && total ? ' ' + numbers.format(working) + ' / ' + numbers.format(total) : '')
            : notice === 'downloaded' ? copy.downloaded : notice === 'splitDone' ? copy.splitDone
                : notice === 'converted' ? copy.converted + (skipped ? ' ' + copy.skippedPages + ': ' + numbers.format(skipped) : '')
                    : notice === 'picturesDone' ? copy.picturesDone + (reduced ? ' ' + copy.reducedPages + ': ' + numbers.format(reduced) : '') : ''}</p>
        {(notice === 'redactError' || notice === 'picturesTooLarge' || notice === 'picturesError' || notice === 'splitTooLarge') && <p role="alert" className="text-sm text-red-800">{copy[notice]}</p>}
        {notice === 'noText' && <p role="alert" className="text-sm text-red-800">{copy.noText}</p>}
        {notice === 'convertError' && <p role="alert" className="text-sm text-red-800">{copy.convertError}</p>}
        {notice === 'exportError' && <p role="alert" className="text-sm text-red-800">{copy.exportError}</p>}
        {result && <p id="pdf-size-result" role="status" className="text-sm font-medium text-slate-800">
            {copy.sizeResult} · {copy.sizeBefore}: {formatBytes(result.before, locale)} → {copy.sizeAfter}: {formatBytes(result.after, locale)}
            {result.recompressed > 0 ? ' · ' + copy.compressedCount + ': ' + numbers.format(result.recompressed) : ' · ' + copy.compressNothing}
        </p>}
    </>;

    return (
        <ToolFrame title={copy.title} homeLabel={copy.home} width={pages.length ? 'max-w-7xl' : 'max-w-5xl'} fill className="space-y-5">
            <div>
                <PageTitle>{copy.title}</PageTitle>
                {shop && <p className="mt-1 font-medium text-blue-900">{locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn}</p>}
                <p className="mt-2 text-slate-700">{copy.privacy}</p>
                <ToolSteps chosen={pages.length > 0} />
            </div>
            <PanelTabs label={copy.title} current={view} onChange={setView}
                tabs={[{ id: 'arrange', label: copy.arrange, icon: 'sort' }, { id: 'compare', label: copy.compare, icon: 'search' }]} />
            <div id="panel-arrange" role="tabpanel" aria-labelledby="tab-arrange" hidden={view !== 'arrange'} className="space-y-5">
            <section className={'rounded-2xl border border-slate-200 bg-white ' + (pages.length ? 'flex flex-wrap items-center gap-x-4 gap-y-2 p-3' : 'space-y-3 p-4 sm:p-5')}>
                <label className="block font-semibold text-slate-900" htmlFor="pdf-files">{copy.add}</label>
                <FilePicker id="pdf-files" multiple names={null} accept=".pdf,application/pdf,.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    describedBy="pdf-limits" disabled={busy}
                    onChange={(event) => {
                        const files = Array.from(event.currentTarget.files ?? []);
                        event.currentTarget.value = '';
                        void add(files);
                    }} />
                {(pages.length > 0 || busy) && <button type="button" className={button} onClick={() => void askConfirm(copy.confirm, { danger: true }).then((yes) => yes && reset())}><IconLabel icon="trash">{copy.clear}</IconLabel></button>}
                <p id="pdf-limits" className={'text-sm text-slate-600 ' + (pages.length ? 'basis-full' : '')}>{copy.limits}</p>
                {issues.length > 0 && <div role="alert" className="basis-full rounded-lg bg-red-50 p-3 text-sm text-red-900">
                    <p className="font-semibold">{copy.failedFiles}</p>
                    <ul className="mt-1 list-disc space-y-1 ps-5">
                        {issues.map(({ name, reason }, index) => <li key={index} className="wrap-anywhere"><bdi>{name}</bdi> · {copy[reason]}</li>)}
                    </ul>
                </div>}
            </section>

            {!pages.length && !busy && <p className="text-slate-600">{copy.empty}</p>}
            {!pages.length && messages}
            {/* The pages take the wide side and the tools stay beside them. On a narrow screen the panel comes apart, so that
                the download button can stay at the bottom of the screen while the pages are scrolled. */}
            {pages.length > 0 && <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_28rem] lg:items-start">
                <section aria-labelledby="pdf-page-list" className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 id="pdf-page-list" className="me-auto text-lg font-semibold text-slate-950">{copy.pages}</h2>
                        <button type="button" className={button} disabled={busy || selected.length === pages.length} onClick={() => selectAll(true)}><IconLabel icon="check">{copy.chooseAll}</IconLabel></button>
                        <button type="button" className={button} disabled={busy || !selected.length} onClick={() => selectAll(false)}><IconLabel icon="close">{copy.chooseNone}</IconLabel></button>
                    </div>
                    {pages.some((page) => page.kind === 'pdf') && <p className="text-sm text-slate-600">{copy.split}</p>}
                    {pages.some((page) => page.kind === 'image') && <p className="text-sm text-slate-600">{copy.imageNote}</p>}
                    <ol className="grid grid-cols-2 gap-2 sm:gap-3 sm:grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]">
                        {pages.map((page, index) => <PageCard key={page.id} locale={locale} page={page} place={index + 1} last={index === pages.length - 1}
                            {...fate(page, index + 1)} url={thumbnails.get(page.id)} boxes={boxes[page.id] ?? []} busy={busy} editing={editing === page.id}
                            onView={() => setViewing(page.id)} onInclude={(included) => update(page.id, { included })} onMove={(by) => move(index, index + by)}
                            onRotate={() => update(page.id, { rotation: (page.rotation + 90) % 360 })} onBlackOut={() => setEditing(page.id)}
                            onRemove={() => removePage(page.id)} />)}
                    </ol>
                </section>

                <aside aria-label={copy.tools} className={'max-lg:contents lg:sticky lg:flex lg:flex-col lg:gap-3 '
                    + (shopMenu ? 'lg:top-20 lg:max-h-[calc(100dvh-6rem)]' : 'lg:top-4 lg:max-h-[calc(100dvh-2rem)]')}>
                    <div className="space-y-3 lg:min-h-0 lg:overflow-y-auto">
                        <PanelTabs label={copy.tools} current={tool} onChange={setTool} tabs={[
                            { id: 'output', label: copy.output, icon: 'file' }, { id: 'finishing', label: copy.tabFinishing, icon: 'sliders' },
                            { id: 'pictures', label: copy.tabPictures, icon: 'image' }, { id: 'office', label: copy.tabOffice, icon: 'clipboard' },
                        ]} />
                        {redacting && <p id="pdf-redact-note" className="rounded-2xl border-2 border-slate-800 bg-white p-3 text-sm text-slate-900">{copy.redactNote}</p>}
                        <div id="panel-output" role="tabpanel" aria-labelledby="tab-output" hidden={tool !== 'output'}>
                        <OutputPreview locale={locale} mode={mode} ranges={ranges} rangesWrong={mode === 'ranges' && ranges.trim() !== '' && pageRanges === null}
                            parts={parts} pageCount={pages.length} finishing={watermarkOn || numbersOn || compress !== 'none'} disabled={busy}
                            onMode={(next) => { setMode(next); setNotice(null); setResult(null); }}
                            onRanges={(next) => { setRanges(next); setNotice(null); setResult(null); }} />
                        </div>
                        <div id="panel-finishing" role="tabpanel" aria-labelledby="tab-finishing" hidden={tool !== 'finishing'} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3">
                            <fieldset disabled={busy} className="min-w-0 space-y-3">
                                <legend className="sr-only">{copy.finishing}</legend>
                                <label className="flex min-h-11 items-center gap-2 font-medium">
                                    <input id="pdf-watermark" type="checkbox" className="size-5 accent-blue-700" checked={watermarkOn}
                                        onChange={(event) => { setWatermarkOn(event.target.checked); setNotice(null); }} />{copy.watermark}
                                </label>
                                {watermarkOn && <div className="grid gap-3">
                                    <label className="block text-sm font-medium">{copy.watermarkText}
                                        <input id="pdf-watermark-text" className={control} maxLength={40} value={watermarkText} aria-invalid={watermarkMissing}
                                            onChange={(event) => { setWatermarkText(event.target.value); setNotice(null); }} />
                                    </label>
                                    <label className="block text-sm font-medium">{copy.watermarkStrength}
                                        <select id="pdf-watermark-strength" className={control} value={strength} onChange={(event) => setStrength(event.target.value as WatermarkStrength)}>
                                            <option value="light">{copy.light}</option><option value="medium">{copy.medium}</option><option value="strong">{copy.strong}</option>
                                        </select>
                                    </label>
                                    {watermarkMissing && <p id="pdf-watermark-error" role="alert" className="text-sm text-red-800">{copy.watermarkEmpty}</p>}
                                </div>}
                                <label className="flex min-h-11 items-center gap-2 font-medium">
                                    <input id="pdf-numbers" type="checkbox" className="size-5 accent-blue-700" checked={numbersOn}
                                        onChange={(event) => { setNumbersOn(event.target.checked); setNotice(null); }} />{copy.numbers}
                                </label>
                                {numbersOn && <div className="grid gap-3">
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
                        </div>
                        <div id="panel-pictures" role="tabpanel" aria-labelledby="tab-pictures" hidden={tool !== 'pictures'} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3">
                            <h2 className="font-semibold text-slate-900">{copy.pictures}</h2>
                            <p id="pdf-pictures-note" className="text-sm text-slate-700">{copy.picturesNote}</p>
                            <div className="grid gap-3">
                                <label className="block text-sm font-medium">{copy.pictureFormat}
                                    <select id="pdf-picture-format" className={control} disabled={busy} value={pictureFormat} onChange={(event) => setPictureFormat(event.target.value as PictureFormat)}>
                                        <option value="jpg">JPG</option><option value="png">PNG</option>
                                    </select>
                                </label>
                                <label className="block text-sm font-medium">{copy.pictureQuality}
                                    <select id="pdf-picture-quality" className={control} disabled={busy} value={quality} onChange={(event) => setQuality(event.target.value as PictureQuality)}>
                                        <option value="screen">{copy.qualityScreen}</option><option value="print">{copy.qualityPrint}</option><option value="sharp">{copy.qualitySharp}</option>
                                    </select>
                                </label>
                            </div>
                            <button id="pdf-to-pictures" type="button" className={button} disabled={busy || !selected.length} aria-describedby="pdf-pictures-note"
                                onClick={() => void toPictures()}><IconLabel icon="download">{copy.toPictures}</IconLabel></button>
                        </div>
                        <div id="panel-office" role="tabpanel" aria-labelledby="tab-office" hidden={tool !== 'office'} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3">
                            <h2 className="font-semibold text-slate-900">{copy.office}</h2>
                            <p id="pdf-office-note" className="text-sm text-slate-700">{copy.officeNote}</p>
                            {redacting && <p id="pdf-office-blocked" className="text-sm font-medium text-slate-900">{copy.officeBlocked}</p>}
                            <div className="flex flex-wrap gap-2">
                                <button id="pdf-to-word" type="button" className={button} disabled={busy || !selected.length || redacting} aria-describedby="pdf-office-note"
                                    onClick={() => void convert('docx')}><IconLabel icon="download">{copy.toWord}</IconLabel></button>
                                <button id="pdf-to-excel" type="button" className={button} disabled={busy || !selected.length || redacting} aria-describedby="pdf-office-note"
                                    onClick={() => void convert('xlsx')}><IconLabel icon="download">{copy.toExcel}</IconLabel></button>
                            </div>
                        </div>
                    </div>
                    <div className={'shrink-0 space-y-2 rounded-2xl border border-slate-200 bg-white p-3 max-lg:sticky max-lg:z-20 max-lg:shadow-lg '
                        + (shopMenu ? 'max-lg:bottom-20' : 'max-lg:bottom-2')}>
                        <button id="pdf-download" type="button" className={primaryButton + ' w-full justify-center'} disabled={busy || !parts.length || watermarkMissing}
                            aria-describedby={redacting ? 'pdf-redact-note' : undefined} onClick={() => void download()}><IconLabel icon="download">
                            {parts.length > 1 ? copy.downloadZip : redacting ? copy.downloadRedacted : mode === 'one' ? copy.download : copy.downloadOne}</IconLabel></button>
                        {watermarkMissing && tool !== 'finishing' && <p role="alert" className="text-sm text-red-800">{copy.watermarkEmpty}</p>}
                        {mode === 'ranges' && ranges.trim() !== '' && pageRanges === null && tool !== 'output' && <p role="alert" className="text-sm text-red-800">{copy.rangesError} {numbers.format(pages.length)}</p>}
                        <p aria-live="polite" className="text-sm text-slate-700">{copy.selection} · {numbers.format(selected.length)} / {numbers.format(pages.length)}</p>
                        {messages}
                    </div>
                </aside>
            </div>}
            </div>
            {viewed >= 0 && <PageViewer entry={pages[viewed]} boxes={boxes[pages[viewed].id] ?? []} place={viewed + 1} locale={locale} onClose={() => setViewing(null)} />}
            {edited >= 0 && <Dialog wide labelledBy="pdf-box-title" onClose={() => setEditing(null)}>
                <RedactEditor entry={pages[edited]} boxes={boxes[pages[edited].id] ?? []} place={edited + 1} locale={locale} disabled={busy}
                    onChange={(next) => changeBoxes(pages[edited].id, next)} onClose={() => setEditing(null)} />
            </Dialog>}
            <div id="panel-compare" role="tabpanel" aria-labelledby="tab-compare" hidden={view !== 'compare'}>
                <ComparePanel locale={locale} />
            </div>
        </ToolFrame>
    );
}
