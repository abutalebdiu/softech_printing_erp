import { Head, Link, usePage } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import CardEditor, { idButton, idInput } from '../id-copy/CardEditor';
import { idCopy } from '../id-copy/copy';
import { a4, cardPresets, cardSheet, cardSize, measuredMm, type Arrangement, type CardPreset, type Side } from '../id-copy/layout';
import { renderCard } from '../id-copy/raster';
import { useCardSide, type CardSideState } from '../id-copy/source';
import { LanguageSwitch, primaryButton, textLink, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import { canvasBlob } from '../photo/canvas';
import { downloadPhoto, imagePagePdf, printImagePage } from '../photo/exports';
import { pixels, type Dimensions } from '../photo/geometry';

const sideOptions: Side[] = ['front', 'back'];

function useCardPreview(card: CardSideState, size: Dimensions, gray: boolean, shadows: boolean) {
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
            setPreview(canvas.toDataURL('image/jpeg', 0.9));
            setFailed(false);
        } catch {
            setPreview(null);
            setFailed(true);
        }
    }, [edits, gray, height, image, shadows, width]);

    return { preview: image ? preview : null, failed };
}

export default function IdCopy({ shop }: { shop: { name_bn: string; name_en: string | null } | null }) {
    const { locale, links } = usePage<SharedProps>().props;
    const copy = idCopy[locale];
    const localeNumber = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { maximumFractionDigits: 2 });
    const front = useCardSide();
    const back = useCardSide();
    const cards = { front, back };
    const [selected, setSelected] = useState<Side>('front');
    const [gray, setGray] = useState(false);
    const [preset, setPreset] = useState<CardPreset | 'custom'>('standard');
    const [shadows, setShadows] = useState(false);
    const [width, setWidth] = useState('85.60');
    const [height, setHeight] = useState('53.98');
    const [arrangement, setArrangement] = useState<Arrangement>('side-by-side');
    const [copies, setCopies] = useState(1);
    const [editingMask, setEditingMask] = useState(false);
    const [working, setWorking] = useState(false);
    const [notice, setNotice] = useState<'exportError' | 'saved' | null>(null);
    const request = useRef(0);
    const measuredWidth = measuredMm(width, 190);
    const measuredHeight = measuredMm(height, 277);
    const valid = preset !== 'custom' || (measuredWidth !== null && measuredHeight !== null);
    const size = preset !== 'custom' ? cardPresets[preset] : { width: measuredWidth ?? cardSize.width, height: measuredHeight ?? cardSize.height };
    const landscape = size.width >= size.height;
    const previewFront = useCardPreview(front, size, gray, shadows);
    const previewBack = useCardPreview(back, size, gray, shadows);
    const previews = { front: previewFront.preview, back: previewBack.preview };
    const sides = sideOptions.filter((side) => cards[side].image !== null);
    const sheet = cardSheet(size, sides, arrangement, shop ? copies : 1);
    const loading = front.loading || back.loading;
    const canExport = sides.length > 0 && sheet.copies > 0 && valid && !working && !loading && !editingMask
        && !previewFront.failed && !previewBack.failed;
    const leave = useDraftConfirmation(sides.length > 0, copy.leave);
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
            const files = sides.map(async (side) => {
                const card = cards[side];
                const canvas = document.createElement('canvas');
                if (!card.image) throw new Error('missing image');
                renderCard(canvas, card.image.samples, pixelSize, card.edits, gray, shadows);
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
        <>
            <Head title={copy.title} />
            <header className="border-b border-slate-200 bg-white">
                <nav className="mx-auto flex min-h-17 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
                    {shop ? <Link href={links.dashboard} onBefore={leave} className={textLink}>{copy.workspace}</Link> : <a href={links.home} className={textLink}>{copy.home}</a>}
                    <LanguageSwitch />
                </nav>
            </header>
            <main className="mx-auto max-w-6xl p-4 sm:p-6 lg:py-9">
                <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{copy.title}</h1>
                {shop && <p className="mt-1 font-medium text-blue-900">{locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn}</p>}
                <p className="mt-2 text-slate-700">{copy.privacy}</p>
                <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
                    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-label={copy.title}>
                        <fieldset disabled={working} className="min-w-0">
                            <div className="mb-4 grid grid-cols-2 gap-2">
                                {sideOptions.map((side) => <button type="button" key={side} onClick={() => chooseSide(side)} aria-pressed={side === selected}
                                    className="min-h-14 rounded-lg border border-slate-200 px-3 py-2 text-left font-semibold text-slate-800 aria-pressed:border-blue-300 aria-pressed:bg-blue-50 aria-pressed:text-blue-950">
                                    {copy[side]}
                                    <span className="block text-xs font-normal">{cards[side].image ? copy.loaded : copy.missing}</span>
                                </button>)}
                            </div>
                            <CardEditor key={selected} side={selected} card={cards[selected]} preview={previews[selected]} labels={copy}
                                editingMask={editingMask} setEditingMask={setEditingMask} landscape={landscape} />
                            {(sides.length > 0 || loading) && <button type="button" className={idButton + ' mt-4'} onClick={clear}>{copy.clear}</button>}
                        </fieldset>
                    </section>
                    <div className="min-w-0 space-y-4">
                        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" aria-labelledby="id-settings">
                            <h2 className="text-lg font-semibold" id="id-settings">{copy.settings}</h2>
                            <fieldset disabled={working} className="mt-3 min-w-0 space-y-3">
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
                            </fieldset>
                        </section>
                        {sides.length > 0 && <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" aria-labelledby="id-sheet">
                            <h2 className="text-lg font-semibold" id="id-sheet">{copy.sheet}</h2>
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
                                <button type="button" className={primaryButton} disabled={!canExport} onClick={() => void exportSheet(false)}>{copy.pdf}</button>
                                <button type="button" className={idButton} disabled={!canExport} onClick={() => void exportSheet(true)}>{copy.print}</button>
                            </div>
                            <p className="text-sm text-slate-700">{copy.printHint}</p>
                            {working && <p role="status" className="text-sm text-blue-800">{copy.preparing}</p>}
                            {(notice === 'exportError' || previewFront.failed || previewBack.failed) && <p role="alert" className="text-sm text-red-800">{copy.exportError}</p>}
                            {notice === 'saved' && <p role="status" className="text-sm text-emerald-800">{copy.saved}</p>}
                        </section>}
                    </div>
                </div>
            </main>
        </>
    );
}
