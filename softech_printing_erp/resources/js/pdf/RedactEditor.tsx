import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { pdfCopy } from './copy';
import { drawEntry } from './output';
import type { PageEntry } from './pages';
import { createReader, releaseCanvas, type PdfReader } from './reader';
import { boxBetween, isBox, movedBox, resizedBox, turnedBox, type Box } from './redact';
import { IconLabel } from '../layouts/ui';

const button = 'min-h-11 rounded-lg border border-slate-300 px-3 font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';
const moves: Record<string, [number, number]> = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] };
const percent = (part: number) => part * 100 + '%';

/**
 * Black boxes are drawn on a preview of one page. `boxes` are kept as parts of the page before the person's own turn,
 * so turning the page later turns the boxes with it; here they are shown and drawn on the turned page.
 */
export default function RedactEditor({ entry, boxes, place, locale, disabled, onChange, onClose }: {
    entry: PageEntry; boxes: Box[]; place: number; locale: 'bn' | 'en'; disabled: boolean;
    onChange: (boxes: Box[]) => void; onClose: () => void;
}) {
    const copy = pdfCopy[locale];
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
    const [ratio, setRatio] = useState(0.7);
    const [draft, setDraft] = useState<Box | null>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const surface = useRef<HTMLDivElement>(null);
    const adder = useRef<HTMLButtonElement>(null);
    const start = useRef<{ x: number; y: number } | null>(null);
    const back = (360 - entry.rotation) % 360;
    const shown = boxes.map((box) => turnedBox(box, entry.rotation));

    useEffect(() => {
        let stopped = false;
        let reader: PdfReader | null = null;
        setState('loading');
        async function show() {
            reader = await createReader();
            if (stopped) return;
            const page = await drawEntry(reader, entry, [], 110, 2_500_000);
            if (!stopped && canvas.current) {
                canvas.current.width = page.canvas.width;
                canvas.current.height = page.canvas.height;
                canvas.current.getContext('2d')?.drawImage(page.canvas, 0, 0);
                setRatio(page.canvas.width / page.canvas.height);
                setState('ready');
            }
            releaseCanvas(page.canvas);
        }
        show().catch(() => { if (!stopped) setState('error'); }).finally(() => void reader?.close());

        return () => {
            stopped = true;
            void reader?.close();
        };
    }, [entry.id, entry.rotation]);

    function point(event: PointerEvent) {
        const area = surface.current!.getBoundingClientRect();

        return { x: (event.clientX - area.left) / area.width, y: (event.clientY - area.top) / area.height };
    }

    function press(event: PointerEvent) {
        if (disabled || state !== 'ready' || event.button !== 0) return;
        start.current = point(event);
        event.currentTarget.setPointerCapture(event.pointerId);
    }

    function drag(event: PointerEvent) {
        if (!start.current) return;
        const at = point(event);
        setDraft(boxBetween(start.current.x, start.current.y, at.x, at.y));
    }

    function release(event: PointerEvent) {
        if (!start.current) return;
        const at = point(event);
        const box = boxBetween(start.current.x, start.current.y, at.x, at.y);
        cancel();
        if (isBox(box)) onChange([...boxes, turnedBox(box, back)]);
    }

    function cancel() {
        start.current = null;
        setDraft(null);
    }

    function remove(index: number) {
        onChange(boxes.filter((_, at) => at !== index));
        adder.current?.focus();
    }

    function key(event: KeyboardEvent, index: number) {
        if (disabled) return;
        if (event.key === 'Delete' || event.key === 'Backspace') {
            event.preventDefault();
            remove(index);
            return;
        }
        const move = moves[event.key];
        if (!move) return;
        event.preventDefault();
        const next = event.shiftKey ? resizedBox(shown[index], ...move) : movedBox(shown[index], ...move);
        onChange(boxes.map((box, at) => at === index ? turnedBox(next, back) : box));
    }

    const title = copy.blackOutTitle + ' ' + numbers.format(place);

    return (
        <div role="group" aria-label={title} className="space-y-3 p-4">
            <h3 id="pdf-box-title" className="font-semibold text-slate-900">{title}</h3>
            <p id={'pdf-box-help-' + entry.id} className="text-sm text-slate-700">{copy.blackOutHelp}</p>
            {state === 'loading' && <p role="status" className="text-sm text-slate-700">{copy.loadingPage}</p>}
            {state === 'error' && <p role="alert" className="text-sm text-red-800">{copy.previewError}</p>}
            {/* The preview leaves part of the screen free, so there is room to scroll past it by touch. */}
            <div className={state === 'ready' ? 'relative mx-auto select-none border border-slate-300' : 'hidden'} style={{ maxWidth: 'calc(60vh * ' + ratio + ')' }}>
                <canvas ref={canvas} role="img" aria-label={copy.pagePreview + ' ' + numbers.format(place)} className="block h-auto w-full" />
                <div ref={surface} data-redact-surface className="absolute inset-0 cursor-crosshair touch-none overflow-hidden"
                    onPointerDown={press} onPointerMove={drag} onPointerUp={release} onPointerCancel={cancel}>
                    {shown.map((box, index) => <button key={index} type="button" disabled={disabled}
                        aria-label={copy.box + ' ' + numbers.format(index + 1)} aria-describedby={'pdf-box-help-' + entry.id}
                        className="absolute bg-black focus-visible:outline-4 focus-visible:outline-offset-1 focus-visible:outline-red-600"
                        style={{ left: percent(box.x), top: percent(box.y), width: percent(box.width), height: percent(box.height) }}
                        onKeyDown={(event) => key(event, index)} />)}
                    {draft && <div aria-hidden="true" className="absolute border-2 border-dashed border-red-600 bg-black/60"
                        style={{ left: percent(draft.x), top: percent(draft.y), width: percent(draft.width), height: percent(draft.height) }} />}
                </div>
            </div>
            <div className="flex flex-wrap gap-2">
                <button ref={adder} type="button" className={button} disabled={disabled || state !== 'ready'}
                    onClick={() => onChange([...boxes, turnedBox({ x: 0.3, y: 0.45, width: 0.4, height: 0.05 }, back)])}><IconLabel icon="plus">{copy.addBox}</IconLabel></button>
                {boxes.map((_, index) => <button key={index} type="button" className={button} disabled={disabled}
                    onClick={() => remove(index)}><IconLabel icon="trash">{copy.removeBox} {numbers.format(index + 1)}</IconLabel></button>)}
                <button type="button" className={button} onClick={onClose}><IconLabel icon="check">{copy.done}</IconLabel></button>
            </div>
        </div>
    );
}
