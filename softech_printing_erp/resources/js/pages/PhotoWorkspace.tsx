import { Link, router, usePage } from '@inertiajs/react';
import { useEffect, useReducer, useRef, useState, type PointerEvent } from 'react';
import { primaryButton, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import ToolFrame from '../layouts/ToolFrame';
import ToolSteps from '../layouts/ToolSteps';
import { PanelTabs, type PanelTab } from '../layouts/page';
import type { BackgroundResult } from '../photo/background';
import { canvasBlob, renderPhoto, type Adjustments } from '../photo/canvas';
import { photoCopy } from '../photo/copy';
import { frameHead, headGuide, zoomLimits } from '../photo/framing';
import { cutOutPerson, type Cutout } from '../photo/removeBackground';
import { downloadPhoto, printPhotoSheet, sheetPdf, withDensity } from '../photo/exports';
import { cropFrame, layoutSheet, millimetres, papers, photoSizes, pixels } from '../photo/geometry';
import SheetPreview from '../photo/SheetPreview';
import { usePhotoSource } from '../photo/source';
import PageTitle from '../layouts/PageTitle';
import { IconLabel } from '../layouts/ui';

type Options = Adjustments & {
    size: keyof typeof photoSizes | 'custom'; width: string; height: string; dpi: number; quality: number;
    paper: keyof typeof papers; copies: number; marks: boolean; removeBackground: boolean; autoFrame: boolean;
};
type History = { previous: Options[]; current: Options; next: Options[] };
type Action = { edit: Partial<Options> } | 'reset' | 'undo' | 'redo' | 'replace';
type WorkMode = 'png' | 'jpg' | 'pdf' | 'print';
type Pan = Pick<Options, 'panX' | 'panY'>;
type Panel = 'size' | 'adjust' | 'background' | 'sheet';
type Drag = { id: number; x: number; y: number; scaleX: number; scaleY: number; original: Pan; latest: Pan };

const defaults: Options = {
    size: '35x45', width: '35', height: '45', dpi: 300, quality: 92,
    rotation: 0, zoom: 100, panX: 0, panY: 0, brightness: 100, contrast: 100, background: '#ffffff', replaceBackground: false, tolerance: 40,
    paper: 'a4', copies: 4, marks: false, removeBackground: false, autoFrame: false,
};
const editDefaults = {
    rotation: 0, zoom: 100, panX: 0, panY: 0, brightness: 100, contrast: 100, background: '#ffffff', replaceBackground: false, tolerance: 40, removeBackground: false, autoFrame: false,
};
const countrySizes = ['35x45', '2x2', '45x55', '3r', '35x50'] as const;
const sizeNotes = { '35x45': 'note3545', '2x2': 'note22', '45x55': 'note4555', '3r': 'note3r', '35x50': 'note3550' } as const;
/** A child under six brings a 3R lab print on a grey background to apply for a passport. */
const childPrint = { size: '3r', background: '#e5e7eb', paper: '3r', copies: 1 } as const satisfies Partial<Options>;
const formControl = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-950';
const secondaryButton = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';

function photoHistory(history: History, action: Action): History {
    const { previous, current, next } = history;
    if (action === 'replace') return { previous: [], current: { ...current, ...editDefaults }, next: [] };
    if (action === 'undo') return previous.length
        ? { previous: previous.slice(0, -1), current: previous[previous.length - 1], next: [current, ...next] } : history;
    if (action === 'redo') return next.length
        ? { previous: [...previous, current], current: next[0], next: next.slice(1) } : history;

    const updated = { ...current, ...(action === 'reset' ? editDefaults : action.edit) };
    if ((Object.keys(updated) as (keyof Options)[]).every((key) => updated[key] === current[key])) return history;
    // Moving, zooming or turning by hand ends automatic framing, so a later size change leaves it alone.
    if (action !== 'reset' && action.edit.autoFrame === undefined
        && (['zoom', 'panX', 'panY', 'rotation'] as const).some((key) => updated[key] !== current[key])) updated.autoFrame = false;

    return { previous: [...previous.slice(-39), current], current: updated, next: [] };
}

function clampPan(value: number): number {
    return Math.max(-100, Math.min(100, Math.round(value)));
}

/** The photo's size in millimetres for these settings, or null while a custom size is not valid. */
function photoMillimetres(options: Options) {
    if (options.size !== 'custom') return photoSizes[options.size];
    const width = millimetres(options.width);
    const height = millimetres(options.height);

    return width !== null && height !== null ? { width, height } : null;
}

/** The automatic framing of the found head for these settings. */
function framingFor(cutout: Cutout | null, options: Options) {
    const photo = photoMillimetres(options);
    if (!cutout?.heads || !photo || cutout.rotation !== options.rotation) return null;
    const { width, height } = cutout.bitmap;
    const source = options.rotation % 180 !== 0 ? { width: height, height: width } : { width, height };

    return frameHead(source, cutout.heads.head, photo, headGuide(options.size, photo));
}

type Received = { id: number; name: string; bytes: number; previewUrl: string };

export default function PhotoWorkspace({ shop, printSheets, transferUrl, received, segmentationBase }: {
    shop: { name_bn: string; name_en: string | null } | null; printSheets: boolean; transferUrl: string | null; received: Received[] | null; segmentationBase: string;
}) {
    const { locale } = usePage<SharedProps>().props;
    const copy = photoCopy[locale];
    const title = printSheets ? copy.studio : copy.title;
    const [history, dispatch] = useReducer(photoHistory, { previous: [], current: defaults, next: [] });
    const [guides, setGuides] = useState(true);
    const [panel, setPanel] = useState<Panel>('size');
    const [dragPan, setDragPan] = useState<Pan | null>(null);
    const [thumbnail, setThumbnail] = useState('');
    const [background, setBackground] = useState<BackgroundResult | null>(null);
    const [working, setWorking] = useState(false);
    const [notice, setNotice] = useState<'saved' | 'exportError' | null>(null);
    const [receivedError, setReceivedError] = useState(false);
    const [fetching, setFetching] = useState<number | null>(null);
    const [cutout, setCutout] = useState<Cutout | null>(null);
    const [removing, setRemoving] = useState(false);
    const [removeProblem, setRemoveProblem] = useState<'removeNoPerson' | 'childNoPerson' | 'removeError' | null>(null);
    const photoRevision = useRef(0);
    const fileInput = useRef<HTMLInputElement>(null);
    const preview = useRef<HTMLCanvasElement>(null);
    const drag = useRef<Drag | null>(null);
    const { source, error, loading, camera, cameraReady, video, decode, openCamera, takePhoto, setCameraReady } = usePhotoSource(() => {
        photoRevision.current++;
        setCutout(null);
        setRemoving(false);
        setRemoveProblem(null);
        dispatch('replace');
        setDragPan(null);
        setNotice(null);
    });
    const settings = history.current;
    const removed = settings.removeBackground && cutout !== null;
    // The cut-out replaces the photo itself, so the chosen colour, tone and crop apply to it as before.
    const picture = removed ? cutout.bitmap : source;
    const framing = removed && settings.autoFrame ? framingFor(cutout, settings) : null;
    const width = millimetres(settings.width);
    const height = millimetres(settings.height);
    const validSize = settings.size !== 'custom' || (width !== null && height !== null);
    const photo = settings.size === 'custom' ? { width: width ?? 35, height: height ?? 45 } : photoSizes[settings.size];
    const target = pixels(photo, settings.dpi);
    const previewScale = 420 / Math.max(target.width, target.height);
    const previewWidth = Math.max(1, Math.round(target.width * previewScale));
    const previewHeight = Math.max(1, Math.round(target.height * previewScale));
    const sheet = layoutSheet(papers[settings.paper], photo, settings.copies);
    const number = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    useDraftConfirmation(!!source && !working, copy.leave);
    const edit = (changes: Partial<Options>) => {
        setNotice(null);
        const resized = settings.autoFrame && ('size' in changes || 'width' in changes || 'height' in changes);
        const reframed = resized ? framingFor(cutout, { ...settings, ...changes }) : null;
        dispatch({ edit: reframed ? { ...changes, zoom: reframed.zoom, panX: reframed.panX, panY: reframed.panY, autoFrame: true } : changes });
    };

    useEffect(() => {
        if (!picture || !preview.current || camera) return;
        try {
            setBackground(renderPhoto(preview.current, picture, { width: previewWidth, height: previewHeight },
                { ...settings, ...dragPan, replaceBackground: settings.replaceBackground && !removed }));
            if (printSheets) setThumbnail(preview.current.toDataURL('image/jpeg', 0.85));
        } catch {
            setNotice('exportError');
        }
    }, [picture, removed, settings, dragPan, previewWidth, previewHeight, printSheets, camera]);

    useEffect(() => () => cutout?.bitmap.close(), [cutout]);

    /** Cuts out the background; with `frame` also crops and positions the head for the chosen size. */
    async function prepare(frame: boolean, changes: Partial<Options> = {}) {
        if (!source || removing) return;
        setRemoveProblem(null);
        const apply = (ready: Cutout) => {
            const framed = frame ? framingFor(ready, { ...settings, ...changes }) : null;
            edit({ ...changes, removeBackground: true, replaceBackground: false,
                ...(framed ? { zoom: framed.zoom, panX: framed.panX, panY: framed.panY, autoFrame: true } : {}) });
        };
        // The head's place depends on how the photo is turned, so a turned photo is read again.
        if (cutout && (!frame || cutout.rotation === settings.rotation)) {
            apply(cutout);
            return;
        }
        const revision = photoRevision.current;
        setRemoving(true);
        try {
            const result = await cutOutPerson(source, segmentationBase, settings.rotation);
            if (revision !== photoRevision.current) {
                result?.bitmap.close();
                return;
            }
            if (result) {
                setCutout(result);
                apply(result);
            } else {
                // The size and colour asked for still apply, so the photo can be placed by hand.
                edit(changes);
                setRemoveProblem(changes.size ? 'childNoPerson' : 'removeNoPerson');
            }
        } catch {
            if (revision === photoRevision.current) {
                edit(changes);
                setRemoveProblem('removeError');
            }
        } finally {
            if (revision === photoRevision.current) setRemoving(false);
        }
    }

    function beginDrag(event: PointerEvent<HTMLCanvasElement>) {
        if (!source || !event.isPrimary || event.button !== 0) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const frame = cropFrame(source, { width: previewWidth, height: previewHeight }, settings.rotation, settings.zoom);
        const original = { panX: settings.panX, panY: settings.panY };
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, original, latest: original,
            scaleX: frame.maxX > 0 ? previewWidth * 100 / (rect.width * frame.maxX) : 0,
            scaleY: frame.maxY > 0 ? previewHeight * 100 / (rect.height * frame.maxY) : 0 };
        event.currentTarget.setPointerCapture(event.pointerId);
    }

    function moveDrag(event: PointerEvent<HTMLCanvasElement>) {
        const active = drag.current;
        if (!active || active.id !== event.pointerId) return;
        active.latest = { panX: clampPan(active.original.panX + (event.clientX - active.x) * active.scaleX),
            panY: clampPan(active.original.panY + (event.clientY - active.y) * active.scaleY) };
        setDragPan(active.latest);
    }

    function endDrag(event: PointerEvent<HTMLCanvasElement>) {
        if (drag.current?.id !== event.pointerId) return;
        if (event.type === 'pointerup') edit(drag.current.latest);
        drag.current = null;
        setDragPan(null);
    }

    async function useReceived(item: Received) {
        if (fetching !== null) return;
        setReceivedError(false);
        setFetching(item.id);
        try {
            const response = await fetch(item.previewUrl, { credentials: 'same-origin', headers: { Accept: 'image/*' } });
            const blob = await response.blob();
            if (!response.ok || !['image/jpeg', 'image/png', 'image/webp'].includes(blob.type)) throw new Error('received');
            await decode(new File([blob], item.name, { type: blob.type }));
        } catch {
            setReceivedError(true);
        } finally {
            setFetching(null);
        }
    }

    async function output(mode: WorkMode) {
        if (!picture || !validSize || working || removing) return;
        const isSheet = mode === 'pdf' || mode === 'print';
        if (isSheet && (!printSheets || sheet.positions.length === 0)) return;
        setWorking(true);
        setNotice(null);
        try {
            const canvas = document.createElement('canvas');
            renderPhoto(canvas, picture, target, { ...settings, replaceBackground: settings.replaceBackground && !removed });
            const blob = await canvasBlob(canvas, mode === 'png' ? 'image/png' : 'image/jpeg', isSheet ? 0.95 : settings.quality / 100);
            if (mode === 'print') {
                await printPhotoSheet(blob, sheet, settings.marks, copy.sheet);
            } else if (mode === 'pdf') {
                downloadPhoto(sheetPdf(await blob.arrayBuffer(), target, sheet, settings.marks), 'passport-photo-' + settings.paper + '.pdf');
            } else {
                downloadPhoto(await withDensity(blob, settings.dpi), 'passport-photo-' + target.width + 'x' + target.height + '.' + mode);
            }
            if (mode !== 'print') setNotice('saved');
        } catch {
            setNotice('exportError');
        } finally {
            setWorking(false);
        }
    }

    const adjustments = [
        { id: 'zoom', name: copy.zoom, ...zoomLimits },
        { id: 'panX', name: copy.horizontal, min: -100, max: 100 },
        { id: 'panY', name: copy.vertical, min: -100, max: 100 },
        { id: 'brightness', name: copy.brightness, min: 60, max: 140 },
        { id: 'contrast', name: copy.contrast, min: 60, max: 140 },
    ] as const;
    const dimensions = (w: number, h: number, unit: string) => number.format(w) + ' × ' + number.format(h) + ' ' + unit;

    const sheetShown = printSheets && !!source && !camera;
    // The sheet tab goes away with the photo, so the page falls back to the first one.
    const shown: Panel = panel === 'sheet' && !sheetShown ? 'size' : panel;
    const panels: PanelTab<Panel>[] = [
        { id: 'size', label: copy.size, icon: 'idCard' },
        { id: 'adjust', label: copy.adjusting, icon: 'sliders' },
        { id: 'background', label: copy.background, icon: 'image' },
        ...(sheetShown ? [{ id: 'sheet', label: copy.sheet, icon: 'printer' } satisfies PanelTab<Panel>] : []),
    ];
    const tabPanel = (id: Panel) => ({ id: 'panel-' + id, role: 'tabpanel', 'aria-labelledby': 'tab-' + id, hidden: shown !== id });

    return (
        <ToolFrame title={title} homeLabel={copy.home} width="max-w-6xl" fill>
            <PageTitle>{title}</PageTitle>
            {shop && <p className="mt-1 font-medium text-blue-900">{locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn}</p>}
            <p className="mt-2 text-slate-700">{copy.privacy}</p>
            <ToolSteps chosen={!!source} />
            <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_30rem]">
                <section aria-label={copy.preview} className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    <div className="grid min-h-64 place-items-center bg-slate-900 p-5 sm:min-h-96">
                        {camera ? <video ref={video} aria-label={copy.cameraPreview} autoPlay muted playsInline className="max-h-[420px] w-full rounded-lg object-contain"
                            onLoadedData={() => setCameraReady(true)} /> : source ? (
                            <div className="relative max-w-full overflow-hidden rounded-sm border border-white/60"
                                style={{ width: 'min(100%, ' + previewWidth + 'px)', aspectRatio: previewWidth / previewHeight }}>
                                <canvas ref={preview} aria-label={copy.preview} role="img" className="block size-full touch-none cursor-grab active:cursor-grabbing"
                                    onPointerDown={beginDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag} />
                                {guides && <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                                    <div className="absolute inset-y-0 left-1/2 border-l border-dashed border-white drop-shadow-sm" />
                                    <div className="absolute inset-x-0 top-[42%] border-t border-dashed border-white drop-shadow-sm" />
                                </div>}
                            </div>
                        ) : <div className="max-w-xs rounded-2xl border border-dashed border-slate-400 px-7 py-10 text-center text-slate-100">{copy.empty}</div>}
                    </div>
                    <div className="space-y-3 p-4">
                        <input ref={fileInput} id="photo-file" type="file" accept="image/jpeg,image/png,image/webp" hidden
                            onChange={(event) => {
                                const file = event.currentTarget.files?.[0];
                                event.currentTarget.value = '';
                                if (file) void decode(file);
                            }} />
                        <div className="flex flex-wrap gap-2">
                            <button type="button" disabled={working} className={primaryButton} onClick={() => fileInput.current?.click()}><IconLabel icon="upload">{source ? copy.replace : copy.choose}</IconLabel></button>
                            <button type="button" disabled={working || loading} className={secondaryButton} onClick={() => void openCamera()}><IconLabel icon={camera ? 'close' : 'camera'}>{camera ? copy.closeCamera : copy.camera}</IconLabel></button>
                            {camera && <button type="button" disabled={!cameraReady || working} onClick={takePhoto} className={secondaryButton}><IconLabel icon="camera">{copy.capture}</IconLabel></button>}
                        </div>
                        {source && !camera && <div className="space-y-2">
                            {!framing && <>
                                <button id="photo-passport" type="button" disabled={removing || working || loading || !validSize}
                                    className={primaryButton + ' min-h-12 w-full text-lg'} onClick={() => void prepare(true)}><IconLabel icon="wand">{copy.makePassport}</IconLabel></button>
                                <p className="text-sm text-slate-700">{copy.makePassportHint}</p>
                            </>}
                            {!(framing && settings.size === childPrint.size && settings.background === childPrint.background) &&
                                <button id="photo-child" type="button" disabled={removing || working || loading}
                                    className={secondaryButton + ' w-full'} onClick={() => void prepare(true, childPrint)}><IconLabel icon="wand">{copy.makeChild}</IconLabel></button>}
                            {removing && <p role="status" className="text-sm font-medium text-blue-800">{copy.removing}</p>}
                            {removeProblem && <p id="photo-remove-problem" role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-800">{copy[removeProblem]}</p>}
                            {framing && <div id="photo-ready" role="status" className={'space-y-2 rounded-lg border p-3 ' + (framing.problems.length ? 'border-amber-300 bg-amber-50' : 'border-emerald-300 bg-emerald-50')}>
                                <p className="font-semibold">{framing.problems.length ? copy.passportCheck : copy.passportReady}</p>
                                {framing.problems.map((problem) => <p key={problem} data-problem={problem} className="text-sm font-medium text-amber-900">{copy[problem]}</p>)}
                                {cutout!.heads!.faces > 1 && <p id="photo-faces" className="text-sm font-medium text-amber-900">{copy.severalFaces}</p>}
                                <p className="text-sm text-slate-800">{copy.passportAdjust}</p>
                                <div className="flex flex-wrap gap-2">
                                    {printSheets && <button id="photo-go-sheet" type="button" className={primaryButton}
                                        onClick={() => { setPanel('sheet'); document.getElementById('tab-sheet')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }}><IconLabel icon="printer">{copy.goSheet}</IconLabel></button>}
                                    <button id="photo-ready-download" type="button" disabled={!validSize || working}
                                        className={printSheets ? secondaryButton : primaryButton} onClick={() => void output('jpg')}><IconLabel icon="download">{copy.readyDownload}</IconLabel></button>
                                </div>
                            </div>}
                        </div>}
                        {source && !camera && <p className="text-sm text-slate-700">{copy.dragHint}</p>}
                        {loading && <p role="status" className="font-medium text-blue-800">{copy.loading}</p>}
                        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-800">{copy[error]}</p>}
                        {received && <div id="photo-received" className="space-y-2 border-t border-slate-200 pt-3">
                            <h2 className="font-semibold">{copy.receivedTitle}</h2>
                            {received.length === 0 ? <p className="text-sm text-slate-700">{copy.receivedEmpty}</p> : <ul className="space-y-2">
                                {received.map((item) => <li key={item.id} data-received={item.id} className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="min-w-0 break-all text-sm font-medium">{item.name}</span>
                                    <button type="button" disabled={working || fetching !== null} className={secondaryButton} onClick={() => void useReceived(item)}><IconLabel icon="check">{copy.receivedUse}</IconLabel></button>
                                </li>)}
                            </ul>}
                            {receivedError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-800">{copy.receivedError}</p>}
                            <div className="flex flex-wrap gap-2">
                                <button type="button" className={secondaryButton} onClick={() => router.reload({ only: ['received'] })}><IconLabel icon="rotate">{copy.receivedRefresh}</IconLabel></button>
                                {transferUrl && <Link href={transferUrl} className={secondaryButton}><IconLabel icon="qr">{copy.receivedOpen}</IconLabel></Link>}
                            </div>
                        </div>}
                    </div>
                </section>
                <div className="min-w-0 space-y-5">
                    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" aria-labelledby="photo-adjust">
                        <h2 className="sr-only" id="photo-adjust">{copy.adjusting}</h2>
                        <PanelTabs label={copy.adjusting} tabs={panels} current={shown} onChange={setPanel} />
                        <div {...tabPanel('size')} className="space-y-4">
                        <label className="block font-medium" htmlFor="photo-size">{copy.size}</label>
                        <select id="photo-size" className={formControl} value={settings.size} onChange={(event) => edit({ size: event.target.value as Options['size'] })}>
                            <optgroup label={copy.sizeGroupCountry}>
                                {countrySizes.map((id) => <option key={id} value={id}>
                                    {id === '2x2' ? dimensions(2, 2, copy.in) + ' · ' + dimensions(50.8, 50.8, copy.mm)
                                        : id === '3r' ? '3R · ' + dimensions(3.5, 5, copy.in)
                                            : dimensions(photoSizes[id].width, photoSizes[id].height, copy.mm)} · {copy[sizeNotes[id]]}
                                </option>)}
                            </optgroup>
                            <optgroup label={copy.sizeGroupCommon}>
                                <option value="30x40">{dimensions(30, 40, copy.mm)}</option>
                                <option value="custom">{copy.custom}</option>
                            </optgroup>
                        </select>
                        {settings.size !== 'custom' && settings.size in sizeNotes && <p id="photo-size-warning" className="text-sm text-slate-700">
                            {settings.size === '3r' ? copy.childRule : copy.sizeWarning}
                        </p>}
                        {settings.size === 'custom' && <div className="grid grid-cols-2 gap-3">
                            {(['width', 'height'] as const).map((field) => <label className="block font-medium" key={field}>
                                {copy[field]}
                                <input id={'photo-' + field} className={formControl + ' mt-1'} inputMode="decimal" maxLength={5} value={settings[field]}
                                    aria-invalid={!millimetres(settings[field])} aria-describedby={validSize ? undefined : 'photo-size-error'}
                                    onChange={(event) => edit({ [field]: event.target.value })} />
                            </label>)}
                            {!validSize && <p id="photo-size-error" role="alert" className="col-span-2 text-sm text-red-700">{copy.invalidSize}</p>}
                        </div>}
                        {validSize && <p id="photo-pixels" className="text-sm font-medium text-slate-700">{dimensions(target.width, target.height, copy.pixel)} · {number.format(settings.dpi)} DPI</p>}
                        <details className="border-t border-slate-200 pt-1">
                            <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-blue-900"><IconLabel icon="sliders">{copy.advanced}</IconLabel></summary>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <label className="block text-sm font-medium">{copy.resolution}
                                    <select id="photo-dpi" value={settings.dpi} className={formControl + ' mt-1'} onChange={(event) => edit({ dpi: Number(event.target.value) })}>
                                        {[150, 300, 600].map((dpi) => <option key={dpi} value={dpi}>{number.format(dpi)}</option>)}
                                    </select>
                                </label>
                                <label className="block text-sm font-medium">{copy.quality}
                                    <select className={formControl + ' mt-1'} value={settings.quality} onChange={(event) => edit({ quality: Number(event.target.value) })}>
                                        {[80, 92, 100].map((quality) => <option key={quality} value={quality}>{number.format(quality)}%</option>)}
                                    </select>
                                </label>
                            </div>
                        </details>
                        </div>
                        <div {...tabPanel('adjust')} className="space-y-4">
                        {!source && <p className="text-slate-700">{copy.empty}</p>}
                        {source && <>
                            <div className="flex flex-wrap gap-2">
                                <button type="button" className={secondaryButton} onClick={() => edit({ rotation: (settings.rotation + 90) % 360, panX: 0, panY: 0 })}><IconLabel icon="rotate">{copy.rotate}</IconLabel></button>
                                <button type="button" className={secondaryButton} disabled={history.previous.length === 0} onClick={() => dispatch('undo')}><IconLabel icon="undo">{copy.undo}</IconLabel></button>
                                <button type="button" className={secondaryButton} disabled={history.next.length === 0} onClick={() => dispatch('redo')}><IconLabel icon="redo">{copy.redo}</IconLabel></button>
                                <button type="button" className={secondaryButton} onClick={() => dispatch('reset')}><IconLabel icon="restore">{copy.reset}</IconLabel></button>
                            </div>
                            <div className="grid gap-x-5 sm:grid-cols-2">
                                {adjustments.map(({ id, name, min, max }) => <label className="block text-sm font-medium" key={id}>
                                    {name} · {number.format(dragPan?.[id as keyof Pan] ?? settings[id])}
                                    <input id={id} type="range" min={min} max={max} value={dragPan?.[id as keyof Pan] ?? settings[id]} className="block min-h-11 w-full accent-blue-700"
                                        onChange={(event) => edit({ [id]: Number(event.target.value) })} />
                                </label>)}
                            </div>
                            <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
                                <input type="checkbox" checked={guides} className="size-5 accent-blue-700" onChange={(event) => setGuides(event.target.checked)} />{copy.guide}
                            </label>
                        </>}
                        </div>
                        <div {...tabPanel('background')} className="space-y-3">
                            <label className="block font-medium" htmlFor="photo-background">{copy.background}</label>
                            <select id="photo-background" className={formControl} value={settings.background} onChange={(event) => edit({ background: event.target.value })}>
                                <option value="#ffffff">{copy.white}</option><option value="#e0f2fe">{copy.blue}</option><option value="#e5e7eb">{copy.gray}</option>
                            </select>
                            {source && <div className="space-y-2">
                                <button id="photo-remove-background" type="button" disabled={removing || working || loading} className={secondaryButton + ' w-full'}
                                    onClick={() => removed ? edit({ removeBackground: false, autoFrame: false }) : void prepare(false)}><IconLabel icon={removed ? 'restore' : 'wand'}>
                                    {removed ? copy.restoreBackground : copy.removeBackground}
                                </IconLabel></button>
                                {removed ? <p id="photo-remove-check" className="text-sm font-medium text-amber-800">{copy.removeCheck}</p>
                                    : <p className="text-sm text-slate-700">{copy.removeHint}</p>}
                            </div>}
                            {source && !removed && <>
                                <label className="flex min-h-11 items-center gap-2 font-medium">
                                    <input id="photo-replace" type="checkbox" checked={settings.replaceBackground} className="size-5 accent-blue-700"
                                        onChange={(event) => edit({ replaceBackground: event.target.checked })} />{copy.replaceBackground}
                                </label>
                                {settings.replaceBackground && <div className="space-y-2">
                                    <label className="block text-sm font-medium">
                                        {copy.tolerance} · {number.format(settings.tolerance)}
                                        <input id="photo-tolerance" type="range" min={10} max={120} value={settings.tolerance} className="block min-h-11 w-full accent-blue-700"
                                            onChange={(event) => edit({ tolerance: Number(event.target.value) })} />
                                    </label>
                                    <p className="text-sm text-slate-700">{copy.backgroundHint}</p>
                                    {background && !background.plain && <p id="photo-background-note" role="status" className="text-sm font-medium text-amber-800">{copy.backgroundBusy}</p>}
                                    {background && background.coverage > 0.85 && <p role="status" className="text-sm font-medium text-amber-800">{copy.backgroundLeak}</p>}
                                    {background && background.coverage < 0.02 && <p role="status" className="text-sm font-medium text-amber-800">{copy.backgroundNone}</p>}
                                </div>}
                            </>}
                        </div>
                        {sheetShown && <div {...tabPanel('sheet')} className="space-y-3">
                            <div className="space-y-3">
                                <h2 className="sr-only" id="photo-sheet">{copy.sheet}</h2>
                                <label className="block font-medium">{copy.paper}
                                    <select id="sheet-paper" value={settings.paper} className={formControl + ' mt-1'} onChange={(event) => edit({ paper: event.target.value as Options['paper'] })}>
                                        <option value="a4">A4 · {dimensions(210, 297, copy.mm)}</option>
                                        <option value="4r">4R · {dimensions(4, 6, copy.in)}</option>
                                        <option value="3r">3R · {dimensions(3.5, 5, copy.in)}</option>
                                    </select>
                                </label>
                                {sheet.capacity > 0 ? <label className="block font-medium">{copy.copies} · {number.format(sheet.positions.length)} / {number.format(sheet.capacity)}
                                    <input id="sheet-copies" type="range" min={1} max={sheet.capacity} value={sheet.positions.length}
                                        className="block min-h-11 w-full accent-blue-700" onChange={(event) => edit({ copies: Number(event.target.value) })} />
                                </label> : <p role="status" className="text-sm text-slate-700">{copy.noFit}</p>}
                                <label className="flex min-h-11 items-center gap-2 font-medium">
                                    <input id="sheet-marks" type="checkbox" className="size-5 accent-blue-700" checked={settings.marks} onChange={(event) => edit({ marks: event.target.checked })} />{copy.marks}
                                </label>
                                <div className="flex flex-wrap gap-2">
                                    <button type="button" disabled={!validSize || !sheet.capacity || working || loading || removing} onClick={() => void output('pdf')} className={primaryButton}><IconLabel icon="download">{copy.pdf}</IconLabel></button>
                                    <button type="button" disabled={!validSize || !sheet.capacity || working || loading || removing} onClick={() => void output('print')} className={secondaryButton}><IconLabel icon="printer">{copy.print}</IconLabel></button>
                                </div>
                                <p className="text-sm text-slate-700">{copy.printHint}</p>
                            </div>
                            {thumbnail && <SheetPreview sheet={sheet} thumbnail={thumbnail} marks={settings.marks} label={copy.sheet} />}
                        </div>}
                    </section>
                    {source && <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" aria-labelledby="photo-download">
                        <h2 className="text-lg font-semibold" id="photo-download">{copy.download}</h2>
                        <div className="flex flex-wrap gap-2">
                            <button type="button" disabled={!validSize || working || loading || removing} onClick={() => void output('jpg')} className={primaryButton}><IconLabel icon="download">JPG</IconLabel></button>
                            <button type="button" disabled={!validSize || working || loading || removing} onClick={() => void output('png')} className={secondaryButton}><IconLabel icon="download">PNG</IconLabel></button>
                        </div>
                        {!validSize && shown !== 'size' && <p role="alert" className="text-sm text-red-800">{copy.invalidSize}</p>}
                        {working && <p role="status" className="text-sm text-blue-800">{copy.preparing}</p>}
                        {notice && <p role={notice === 'exportError' ? 'alert' : 'status'} className={notice === 'exportError' ? 'text-red-800' : 'text-emerald-800'}>{copy[notice]}</p>}
                    </section>}
                </div>
            </div>
        </ToolFrame>
    );
}
