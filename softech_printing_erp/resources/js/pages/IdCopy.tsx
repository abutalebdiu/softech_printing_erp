import { usePage } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import CardEditor, { idButton, idInput } from '../id-copy/CardEditor';
import { idCopy } from '../id-copy/copy';
import { a4, cardPresets, cardSheet, cardSize, measuredMm, type Arrangement, type CardPreset, type Side } from '../id-copy/layout';
import { renderCard } from '../id-copy/raster';
import { useCardSide, type CardSideState } from '../id-copy/source';
import { drawStamp, purposeLimit, stampLines } from '../id-copy/stamp';
import { primaryButton, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import ToolFrame from '../layouts/ToolFrame';
import ToolSteps from '../layouts/ToolSteps';
import { PanelTabs } from '../layouts/page';
import { canvasBlob } from '../photo/canvas';
import { downloadPhoto, imagePagePdf, printImagePage } from '../photo/exports';
import { pixels, type Dimensions } from '../photo/geometry';
import PageTitle from '../layouts/PageTitle';
import { dhakaDay } from '../layouts/table';
import { IconLabel } from '../layouts/ui';

const sideOptions: Side[] = ['front', 'back'];
const stampFont = () => getComputedStyle(document.body).fontFamily || 'sans-serif';

function useCardPreview(card: CardSideState, size: Dimensions, gray: boolean, shadows: boolean, stamp: string) {
    const [preview, setPreview] = useState<string | null>(null);
    const [failed, setFailed] = useState(false);
    const { image, edits } = card;
    const { width, height } = size;
    useEffect(() => {
        if (!image) {
            setPreview(null);
            setFailed(false);
            return;
        }
        try {
            const canvas = document.createElement('canvas');
            const scale = 460 / Math.max(width, height);
            renderCard(canvas, image.samples, { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }, edits, gray, shadows);
            if (stamp) drawStamp(canvas, stamp.split('\n'), stampFont());
            setPreview(canvas.toDataURL('image/jpeg', 0.9));
            setFailed(false);
        } catch {
            setPreview(null);
            setFailed(true);
        }
    }, [edits, gray, height, image, shadows, stamp, width]);

    return { preview: image ? preview : null, failed };
}

export default function IdCopy({ shop }: { shop: { name_bn: string; name_en: string | null } | null }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = idCopy[locale];
    const localeNumber = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { maximumFractionDigits: 2 });
    const front = useCardSide();
    const back = useCardSide();
    const cards = { front, back };
    const [selected, setSelected] = useState<Side>('front');
    const [gray, setGray] = useState(false);
    const [preset, setPreset] = useState<CardPreset | 'custom'>('standard');
    const [shadows, setShadows] = useState(false);
    const [stamped, setStamped] = useState(false);
    const [purpose, setPurpose] = useState('');
    const [day, setDay] = useState(() => dhakaDay(new Date().toISOString()));
    const [width, setWidth] = useState('85.60');
    const [height, setHeight] = useState('53.98');
    const [arrangement, setArrangement] = useState<Arrangement>('side-by-side');
    const [copies, setCopies] = useState(1);
    const [editingMask, setEditingMask] = useState(false);
    const [panel, setPanel] = useState<'layout' | 'stamp'>('layout');
    const [working, setWorking] = useState(false);
    const [notice, setNotice] = useState<'exportError' | 'saved' | null>(null);
    const request = useRef(0);
    const measuredWidth = measuredMm(width, 190);
    const measuredHeight = measuredMm(height, 277);
    const valid = preset !== 'custom' || (measuredWidth !== null && measuredHeight !== null);
    const size = preset !== 'custom' ? cardPresets[preset] : { width: measuredWidth ?? cardSize.width, height: measuredHeight ?? cardSize.height };
    const landscape = size.width >= size.height;
    const stampText = stamped ? stampLines(copy.stampFor, purpose, day, locale) : null;
    const stamp = stampText?.join('\n') ?? '';
    const previewFront = useCardPreview(front, size, gray, shadows, stamp);
    const previewBack = useCardPreview(back, size, gray, shadows, stamp);
    const previews = { front: previewFront.preview, back: previewBack.preview };
    const sides = sideOptions.filter((side) => cards[side].image !== null);
    const sheet = cardSheet(size, sides, arrangement, shop ? copies : 1);
    const loading = front.loading || back.loading;
    // A stamp that was asked for is never left off the paper because a box is still empty.
    const canExport = sides.length > 0 && sheet.copies > 0 && valid && !working && !loading && !editingMask
        && !previewFront.failed && !previewBack.failed && (!stamped || stampText !== null);
    useDraftConfirmation(sides.length > 0, copy.leave);
    const dimensions = (value: Dimensions) => localeNumber.format(value.width) + ' × ' + localeNumber.format(value.height) + ' ' + copy.mm;

    useEffect(() => {
        const invalidate = () => { request.current++; };
        window.addEventListener('pagehide', invalidate);
        return () => {
            window.removeEventListener('pagehide', invalidate);
            invalidate();
        };
    }, []);

    function choosePreset(next: CardPreset | 'custom') {
        setPreset(next);
        setArrangement(next === 'passport' || next === 'birth' ? 'stacked' : 'side-by-side');
    }

    function chooseSide(side: Side) {
        setSelected(side);
        setEditingMask(false);
        setNotice(null);
    }

    function clear() {
        request.current++;
        front.clear();
        back.clear();
        // The next customer starts without this one's words.
        setStamped(false);
        setPurpose('');
        setDay(dhakaDay(new Date().toISOString()));
        setWorking(false);
        chooseSide('front');
    }

    async function exportSheet(print: boolean) {
        if (!canExport) return;
        const job = ++request.current;
        setWorking(true);
        setNotice(null);
        try {
            const pixelSize = pixels(size, 300);
            if (stampText) await document.fonts.load('700 32px ' + stampFont(), stamp).catch(() => []);
            const files = sides.map(async (side) => {
                const card = cards[side];
                const canvas = document.createElement('canvas');
                if (!card.image) throw new Error('missing image');
                renderCard(canvas, card.image.samples, pixelSize, card.edits, gray, shadows);
                if (stampText) drawStamp(canvas, stampText, stampFont());
                return { blob: await canvasBlob(canvas, 'image/jpeg', 0.98), boxes: sheet.boxes[side] };
            });
            const images = await Promise.all(files);
            if (job !== request.current) return;
            if (print) {
                await printImagePage(images, a4, copy.title);
            } else {
                const pdf = await Promise.all(images.map(async ({ blob, boxes }) => ({ jpeg: await blob.arrayBuffer(), size: pixelSize, boxes })));
                if (job !== request.current) return;
                downloadPhoto(imagePagePdf(pdf, a4), 'id-copy-a4.pdf');
                setNotice('saved');
            }
        } catch {
            if (job === request.current) setNotice('exportError');
        } finally {
            if (job === request.current) setWorking(false);
        }
    }

    return (
        <ToolFrame title={copy.title} homeLabel={copy.home} width="max-w-6xl" fill>
            <PageTitle>{copy.title}</PageTitle>
            {shop && <p className="mt-1 font-medium text-blue-900">{locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn}</p>}
            <p className="mt-2 text-slate-700">{copy.privacy}</p>
            <ToolSteps chosen={!!(front.image || back.image)} />
            <div className="@container mt-5">
            <div className={'grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_28rem] ' + (sides.length > 0 ? '@min-[84rem]:grid-cols-[minmax(0,1fr)_28rem_24rem]' : '')}>
                <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-label={copy.title}>
                    <fieldset disabled={working} className="min-w-0">
                        <div className="mb-4 grid grid-cols-2 gap-2">
                            {sideOptions.map((side) => <button type="button" key={side} onClick={() => chooseSide(side)} aria-pressed={side === selected}
                                className="min-h-14 rounded-lg border border-slate-200 px-3 py-2 text-left font-semibold text-slate-800 aria-pressed:border-blue-300 aria-pressed:bg-blue-50 aria-pressed:text-blue-950">
                                <IconLabel icon={cards[side].image ? 'check' : 'idCard'}>{copy[side]}</IconLabel>
                                <span className="block text-xs font-normal">{cards[side].image ? copy.loaded : copy.missing}</span>
                            </button>)}
                        </div>
                        <CardEditor key={selected} side={selected} card={cards[selected]} preview={previews[selected]} labels={copy}
                            editingMask={editingMask} setEditingMask={setEditingMask} landscape={landscape} />
                        {(sides.length > 0 || loading) && <button type="button" className={idButton + ' mt-4'} onClick={clear}><IconLabel icon="trash">{copy.clear}</IconLabel></button>}
                    </fieldset>
                </section>
                <div className="min-w-0 space-y-4 @min-[84rem]:contents">
                    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" aria-labelledby="id-settings">
                        <h2 className="sr-only" id="id-settings">{copy.settings}</h2>
                        <PanelTabs label={copy.settings} current={panel} onChange={setPanel}
                            tabs={[{ id: 'layout', label: copy.settings, icon: 'sliders' }, { id: 'stamp', label: copy.stampTab, icon: 'pen' }]} />
                        <fieldset disabled={working} className="mt-3 min-w-0">
                            <div id="panel-layout" role="tabpanel" aria-labelledby="tab-layout" hidden={panel !== 'layout'} className="space-y-3">
                            <label className="block font-medium">{copy.size}
                                <select id="id-size" value={preset} className={idInput} onChange={(event) => choosePreset(event.target.value as CardPreset | 'custom')}>
                                    <option value="standard">{copy.usual} · {dimensions(cardSize)}</option>
                                    <option value="passport">{copy.passport} · {dimensions(cardPresets.passport)}</option>
                                    <option value="birth">{copy.birth} · {dimensions(cardPresets.birth)}</option>
                                    <option value="custom">{copy.custom}</option>
                                </select>
                            </label>
                            {preset === 'birth' && <p id="id-birth-hint" className="text-sm text-slate-700">{copy.birthHint}</p>}
                            {preset === 'custom' && <div className="grid grid-cols-2 gap-3">
                                <label className="block font-medium">{copy.width}
                                    <input id="id-width" inputMode="decimal" className={idInput} value={width} maxLength={6}
                                        aria-invalid={measuredWidth === null} onChange={(event) => setWidth(event.target.value)} />
                                </label>
                                <label className="block font-medium">{copy.height}
                                    <input id="id-height" inputMode="decimal" className={idInput} value={height} maxLength={6}
                                        aria-invalid={measuredHeight === null} onChange={(event) => setHeight(event.target.value)} />
                                </label>
                                {!valid && <p role="alert" className="col-span-2 text-sm text-red-800">{copy.invalidSize}</p>}
                            </div>}
                            {sides.length === 2 && <label className="block font-medium">{copy.arrangement}
                                <select id="id-arrangement" className={idInput} value={arrangement} onChange={(event) => setArrangement(event.target.value as Arrangement)}>
                                    <option value="side-by-side">{copy.beside}</option>
                                    <option value="stacked">{copy.stacked}</option>
                                </select>
                            </label>}
                            <label className="flex min-h-11 items-center gap-2 font-medium">
                                <input id="id-grayscale" type="checkbox" className="size-5 accent-blue-700" checked={gray} onChange={(event) => setGray(event.target.checked)} />{copy.grayscale}
                            </label>
                            <label className="flex min-h-11 items-center gap-2 font-medium">
                                <input id="id-shadows" type="checkbox" className="size-5 accent-blue-700" checked={shadows} onChange={(event) => setShadows(event.target.checked)} />{copy.shadows}
                            </label>
                            {shop && sheet.capacity > 1 && <label className="block font-medium">{copy.copies} · {localeNumber.format(sheet.copies)}
                                <input id="id-copies" type="range" className="block min-h-11 w-full accent-blue-700" min={1} max={sheet.capacity}
                                    value={sheet.copies} onChange={(event) => setCopies(Number(event.target.value))} />
                            </label>}
                            </div>
                            <div id="panel-stamp" role="tabpanel" aria-labelledby="tab-stamp" hidden={panel !== 'stamp'} className="space-y-2">
                                <label className="flex min-h-11 items-center gap-2 font-medium">
                                    <input id="id-stamp" type="checkbox" className="size-5 shrink-0 accent-blue-700" checked={stamped} onChange={(event) => setStamped(event.target.checked)} />{copy.stamp}
                                </label>
                                {stamped && <>
                                    <label className="block font-medium">{copy.stampPurpose}
                                        <input id="id-stamp-purpose" className={idInput} value={purpose} maxLength={purposeLimit} autoComplete="off"
                                            onChange={(event) => setPurpose(event.target.value)} />
                                    </label>
                                    <label className="block font-medium">{copy.stampDate}
                                        <input id="id-stamp-date" type="date" className={idInput} value={day} onChange={(event) => setDay(event.target.value)} />
                                    </label>
                                    {!stampText && <p id="id-stamp-needed" role="status" className="text-sm font-medium text-amber-800">{copy.stampNeeded}</p>}
                                    <p className="text-sm text-slate-700">{copy.stampHint}</p>
                                </>}
                            </div>
                        </fieldset>
                    </section>
                    {sides.length > 0 && <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" aria-labelledby="id-sheet">
                        <h2 className="text-lg font-semibold" id="id-sheet">{copy.sheet}</h2>
                        {!valid && panel !== 'layout' && <p role="alert" className="text-sm text-red-800">{copy.invalidSize}</p>}
                        {stamped && !stampText && panel !== 'stamp' && <p role="status" className="text-sm font-medium text-amber-800">{copy.stampNeeded}</p>}
                        {valid && sheet.capacity === 0 && <p role="status" className="text-sm text-slate-700">{copy.noFit}</p>}
                        {valid && sheet.copies > 0 && <div className="rounded-lg border border-slate-200 bg-slate-100 p-4">
                            <div className="relative mx-auto w-full max-w-50 bg-white shadow-sm" style={{ aspectRatio: a4.width / a4.height }}>
                                {sides.flatMap((side) => {
                                    const dataUrl = previews[side];
                                    return dataUrl ? sheet.boxes[side].map(({ x, y, width, height }, index) => <img
                                        key={side + index} alt="" src={dataUrl} className="absolute"
                                        style={{ left: x * 100 / a4.width + '%', top: y * 100 / a4.height + '%',
                                            width: width * 100 / a4.width + '%', height: height * 100 / a4.height + '%' }} />) : [];
                                })}
                            </div>
                        </div>}
                        <div className="flex flex-wrap gap-2">
                            <button type="button" className={primaryButton} disabled={!canExport} onClick={() => void exportSheet(false)}><IconLabel icon="download">{copy.pdf}</IconLabel></button>
                            <button type="button" className={idButton} disabled={!canExport} onClick={() => void exportSheet(true)}><IconLabel icon="printer">{copy.print}</IconLabel></button>
                        </div>
                        <p className="text-sm text-slate-700">{copy.printHint}</p>
                        {working && <p role="status" className="text-sm text-blue-800">{copy.preparing}</p>}
                        {(notice === 'exportError' || previewFront.failed || previewBack.failed) && <p role="alert" className="text-sm text-red-800">{copy.exportError}</p>}
                        {notice === 'saved' && <p role="status" className="text-sm text-emerald-800">{copy.saved}</p>}
                    </section>}
                </div>
            </div>
            </div>
        </ToolFrame>
    );
}
