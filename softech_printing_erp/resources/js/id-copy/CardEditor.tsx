import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { primaryButton } from '../layouts/AccountLayout';
import type { Point } from '../photo/geometry';
import type { IdLabels } from './copy';
import { cardCorners, clampFraction, normalisedPoint, validCorners, type Quad, type Side } from './layout';
import type { Mask } from './raster';
import type { CardSideState } from './source';
import { IconLabel } from '../layouts/ui';

export const idButton = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-800 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';
export const idInput = 'mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-900';

const maskFields = ['maskLeft', 'maskTop', 'maskWidth', 'maskHeight'] as const;
const initialValues = { maskLeft: '10', maskTop: '10', maskWidth: '30', maskHeight: '15' };

const boxFrom = (start: Point, end: Point): Mask => ({
    x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y),
});

function translatedInteger(raw: string): number {
    const value = raw.trim().replace(/[০-৯]/g, (digit) => String('০১২৩৪৫৬৭৮৯'.indexOf(digit)));
    return /^[0-9]{1,3}$/.test(value) ? Number(value) : Number.NaN;
}

export default function CardEditor({ side, card, preview, labels, editingMask, setEditingMask, landscape }: {
    side: Side; card: CardSideState; preview: string | null; labels: IdLabels; editingMask: boolean; setEditingMask: (editing: boolean) => void; landscape: boolean;
}) {
    const input = useRef<HTMLInputElement>(null);
    const sourceCanvas = useRef<HTMLCanvasElement>(null);
    const cornerDrag = useRef<{ id: number; index: number; corners: Quad } | null>(null);
    const maskDrag = useRef<{ id: number; start: Point } | null>(null);
    const [cornerDraft, setCornerDraft] = useState<Quad | null>(null);
    const [maskDraft, setMaskDraft] = useState<Mask | null>(null);
    const [notice, setNotice] = useState<'invalidCorners' | 'maskInvalid' | 'maskLimit' | null>(null);
    const [percentages, setPercentages] = useState(initialValues);
    const corners = cornerDraft ?? card.edits.corners;
    const locked = card.edits.masks.length > 0;

    useEffect(() => {
        const canvas = sourceCanvas.current;
        if (!canvas || !card.image) return;
        const original = card.image.original;
        const scale = 640 / Math.max(original.width, original.height);
        canvas.width = Math.max(1, Math.round(original.width * scale));
        canvas.height = Math.max(1, Math.round(original.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(original, 0, 0, canvas.width, canvas.height);
        corners.forEach(({ x, y }, index) => {
            if (index === 0) ctx.beginPath();
            ctx.lineTo(x * canvas.width, y * canvas.height);
        });
        ctx.closePath();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#2563eb';
        ctx.stroke();
    }, [card.image, corners]);

    function resetInteraction() {
        cornerDrag.current = null;
        maskDrag.current = null;
        setCornerDraft(null);
        setMaskDraft(null);
        setNotice(null);
        setEditingMask(false);
    }

    function changedCorner(index: number, point: Point): Quad {
        const next = [...card.edits.corners] as Quad;
        next[index] = point;
        return next;
    }

    function applyCorners(next: Quad) {
        if (!validCorners(next)) {
            setNotice('invalidCorners');
            return;
        }
        setNotice(null);
        card.edit({ corners: next });
    }

    function moveCorner(event: PointerEvent<HTMLButtonElement>) {
        if (!cornerDrag.current || cornerDrag.current.id !== event.pointerId || !sourceCanvas.current || locked) return;
        const next = changedCorner(cornerDrag.current.index, normalisedPoint(sourceCanvas.current.getBoundingClientRect(), event.clientX, event.clientY));
        cornerDrag.current.corners = next;
        setCornerDraft(next);
    }

    function endCorner(event: PointerEvent<HTMLButtonElement>) {
        if (cornerDrag.current?.id !== event.pointerId) return;
        if (event.type === 'pointerup' && !locked) applyCorners(cornerDrag.current.corners);
        cornerDrag.current = null;
        setCornerDraft(null);
    }

    function keyboardCorner(event: KeyboardEvent<HTMLButtonElement>, index: number) {
        const movement: Record<string, Point> = {
            ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
            ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
        };
        const direction = movement[event.key];
        if (!direction || locked) return;
        event.preventDefault();
        const point = card.edits.corners[index];
        const step = event.shiftKey ? 0.05 : 0.01;
        applyCorners(changedCorner(index, { x: clampFraction(point.x + direction.x * step), y: clampFraction(point.y + direction.y * step) }));
    }

    function addMask(mask: Mask) {
        if (card.edits.masks.length >= 20) {
            setNotice('maskLimit');
            return;
        }
        if (!(mask.x >= 0 && mask.y >= 0 && mask.width >= 0.005 && mask.height >= 0.005
            && mask.x + mask.width <= 1.000001 && mask.y + mask.height <= 1.000001)) {
            setNotice('maskInvalid');
            return;
        }

        card.edit({ masks: [...card.edits.masks, mask] });
        resetInteraction();
    }

    function addMeasuredMask(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const [x, y, width, height] = maskFields.map((field) => translatedInteger(percentages[field]) / 100);
        addMask({ x, y, width, height });
    }

    function moveMask(event: PointerEvent<HTMLDivElement>) {
        if (maskDrag.current?.id !== event.pointerId) return;
        const point = normalisedPoint(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY);
        setMaskDraft(boxFrom(maskDrag.current.start, point));
    }

    function endMask(event: PointerEvent<HTMLDivElement>) {
        if (maskDrag.current?.id !== event.pointerId) return;
        if (event.type === 'pointerup') {
            addMask(boxFrom(maskDrag.current.start, normalisedPoint(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY)));
        }
        maskDrag.current = null;
        setMaskDraft(null);
    }

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
                <input id={'id-file-' + side} ref={input} hidden type="file" accept="image/jpeg,image/png,image/webp"
                    onChange={(event) => {
                        const file = event.currentTarget.files?.[0];
                        event.currentTarget.value = '';
                        if (file) {
                            resetInteraction();
                            void card.load(file, landscape);
                        }
                    }} />
                <button type="button" className={primaryButton} onClick={() => input.current?.click()}><IconLabel icon={card.image ? 'rotate' : 'upload'}>{card.image ? labels.replace : labels.choose}</IconLabel></button>
                {(card.image || card.loading) && <button type="button" className={idButton} onClick={() => { resetInteraction(); card.clear(); }}><IconLabel icon="trash">{labels.remove}</IconLabel></button>}
            </div>
            {card.loading && <p role="status" className="text-sm font-medium text-blue-800">{labels.loading}</p>}
            {card.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{labels[card.error]}</p>}
            {!card.image ? <p className="rounded-lg border border-dashed border-slate-300 p-5 text-slate-700">{labels.empty}</p> : (
                <>
                    <div className="grid gap-4 xl:grid-cols-2">
                        <section className="rounded-xl border border-slate-200 bg-slate-100 p-3" aria-label={labels.original}>
                            <h3 className="font-semibold">{labels.original}</h3>
                            <div className="px-5 py-6">
                                <div className="relative mx-auto w-full max-w-md">
                                    <canvas ref={sourceCanvas} className="block h-auto w-full rounded-sm" aria-label={labels.original} role="img" />
                                    {corners.map(({ x, y }, index) => <button
                                        key={index} type="button" disabled={locked} aria-label={labels.cornerLabels[index]}
                                        className="absolute grid size-11 -translate-1/2 cursor-move touch-none place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-blue-700 disabled:cursor-default"
                                        style={{ left: x * 100 + '%', top: y * 100 + '%' }}
                                        onPointerDown={(event) => {
                                            if (!event.isPrimary || event.button !== 0 || locked) return;
                                            cornerDrag.current = { id: event.pointerId, index, corners: card.edits.corners };
                                            event.currentTarget.setPointerCapture(event.pointerId);
                                        }}
                                        onPointerMove={moveCorner} onPointerUp={endCorner} onPointerCancel={endCorner} onLostPointerCapture={endCorner}
                                        onKeyDown={(event) => keyboardCorner(event, index)}>
                                        <span className="grid size-6 place-items-center rounded-full border-2 border-white bg-blue-700 text-xs font-bold text-white shadow-sm">{index + 1}</span>
                                    </button>)}
                                </div>
                            </div>
                            <p className="text-sm text-slate-700">{locked ? labels.maskGuard : labels.corners}</p>
                            {card.detected && <p id={'id-detected-' + side} role="status" className={'mt-1 text-sm font-medium ' + (card.detected === 'found' ? 'text-emerald-800' : 'text-amber-800')}>
                                {card.detected === 'found' ? labels.detectedFound : labels.detectedMissing}
                            </p>}
                        </section>
                        <section className="rounded-xl border border-slate-200 bg-slate-100 p-3" aria-label={labels.corrected}>
                            <h3 className="font-semibold">{labels.corrected}</h3>
                            {preview && <div className={'relative mt-3 ' + (editingMask ? 'cursor-crosshair touch-none' : '')}
                                onPointerDown={(event) => {
                                    if (!editingMask || !event.isPrimary || event.button !== 0) return;
                                    maskDrag.current = { id: event.pointerId, start: normalisedPoint(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY) };
                                    event.currentTarget.setPointerCapture(event.pointerId);
                                }}
                                onPointerMove={moveMask} onPointerUp={endMask} onPointerCancel={endMask} onLostPointerCapture={endMask}>
                                <img draggable={false} src={preview} alt={labels.corrected} className="block w-full rounded-sm" />
                                {maskDraft && <span aria-hidden="true" className="pointer-events-none absolute border-2 border-white bg-slate-950/70"
                                    style={{ left: maskDraft.x * 100 + '%', top: maskDraft.y * 100 + '%', width: maskDraft.width * 100 + '%', height: maskDraft.height * 100 + '%' }} />}
                            </div>}
                        </section>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={locked} className={idButton} onClick={() => { setNotice(null); card.detect(landscape); }}><IconLabel icon="scan">{labels.detectAgain}</IconLabel></button>
                        <button type="button" disabled={locked} className={idButton} onClick={() => applyCorners(cardCorners)}><IconLabel icon="restore">{labels.resetCorners}</IconLabel></button>
                        <button type="button" disabled={locked} className={idButton} onClick={() => card.edit({ rotation: (card.edits.rotation + 1) % 4 })}><IconLabel icon="rotate">{labels.rotate}</IconLabel></button>
                        <button type="button" disabled={!preview || card.edits.masks.length >= 20} className={idButton}
                            aria-expanded={editingMask} onClick={() => { setNotice(null); setEditingMask(!editingMask); }}><IconLabel icon="eyeOff">{labels.mask}</IconLabel></button>
                    </div>
                    {notice && <p role="alert" className="text-sm font-medium text-red-800">{labels[notice]}</p>}
                    {editingMask && <form onSubmit={addMeasuredMask} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <p className="text-sm text-slate-700">{labels.maskHint}</p>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            {maskFields.map((field) => <label key={field} className="block text-sm font-medium">
                                {labels[field]}
                                <input id={field} value={percentages[field]} type="text" inputMode="numeric" maxLength={3} className={idInput}
                                    onChange={(event) => setPercentages({ ...percentages, [field]: event.target.value })} />
                            </label>)}
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <button type="submit" className={primaryButton}><IconLabel icon="plus">{labels.addMask}</IconLabel></button>
                            <button type="button" className={idButton} onClick={resetInteraction}><IconLabel icon="close">{labels.cancel}</IconLabel></button>
                        </div>
                    </form>}
                    {card.edits.masks.length > 0 && <ol className="flex flex-wrap gap-2">
                        {card.edits.masks.map((mask, index) => <li key={index}>
                            <button type="button" className={idButton + ' text-sm'} onClick={() => {
                                card.edit({ masks: card.edits.masks.filter((item) => item !== mask) });
                                setNotice(null);
                            }}><IconLabel icon="trash">{labels.removeMask} {index + 1}</IconLabel></button>
                        </li>)}
                    </ol>}
                </>
            )}
        </div>
    );
}
