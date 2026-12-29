/** What the listed pages look like: a picture of each, and one page larger in a dialog. */
import { useEffect, useRef, useState } from 'react';
import { canvasBlob } from '../photo/canvas';
import { Dialog, IconLabel } from '../layouts/ui';
import { pdfCopy } from './copy';
import { drawEntry } from './output';
import type { PageEntry } from './pages';
import { createReader, releaseCanvas, type PdfReader } from './reader';
import type { Box } from './redact';

const percent = (part: number) => part * 100 + '%';

/**
 * A picture of every listed page, drawn one after another, by the page's id. A page is drawn before the person's own
 * turn and without boxes; `PageThumbnail` adds both, so neither needs a new drawing. '' means it could not be drawn.
 */
export function usePageThumbnails(pages: PageEntry[]): Map<number, string> {
    const urls = useRef(new Map<number, string>());
    const [, setDrawn] = useState(0);
    // Only which pages are listed matters: a new order or turn draws nothing again.
    const listed = pages.map((page) => page.id).sort((a, b) => a - b).join();

    useEffect(() => {
        const ids = new Set(pages.map((page) => page.id));
        for (const [id, url] of urls.current) {
            if (ids.has(id)) continue;
            URL.revokeObjectURL(url);
            urls.current.delete(id);
        }
        const missing = pages.filter((page) => !urls.current.has(page.id));
        if (!missing.length) return;

        let stopped = false;
        let reader: PdfReader | null = null;
        async function draw() {
            reader = await createReader();
            for (const page of missing) {
                if (stopped) return;
                let url = '';
                try {
                    const drawn = await drawEntry(reader, { ...page, rotation: 0 }, [], 72, 400_000);
                    url = URL.createObjectURL(await canvasBlob(drawn.canvas, 'image/jpeg', 0.8));
                    releaseCanvas(drawn.canvas);
                } catch {
                    // One page that cannot be drawn does not stop the others.
                }
                if (stopped) {
                    URL.revokeObjectURL(url);
                    return;
                }
                urls.current.set(page.id, url);
                setDrawn((count) => count + 1);
            }
        }
        draw().catch(() => undefined).finally(() => void reader?.close());

        return () => {
            stopped = true;
            void reader?.close();
        };
    }, [listed]);

    useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), []);

    return urls.current;
}

/**
 * The page as large as its card allows. `rotation` is the person's own turn. The boxes are placed on the page before
 * that turn, so they turn with it.
 */
export function PageThumbnail({ url, rotation, boxes }: { url: string | undefined; rotation: number; boxes: Box[] }) {
    // Turned on its side, the picture's width has to fit the height of the card and the other way round.
    const sideways = rotation % 180 !== 0;

    return <span className="flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-md bg-slate-100 [container-type:size]">
        {url && <span className="relative block shrink-0" style={{ transform: 'rotate(' + rotation + 'deg)' }}>
            <img src={url} alt="" className={'block bg-white shadow ' + (sideways ? 'max-h-[94cqw] max-w-[94cqh]' : 'max-h-[94cqh] max-w-[94cqw]')} />
            {boxes.map((box, index) => <span key={index} className="absolute bg-black"
                style={{ left: percent(box.x), top: percent(box.y), width: percent(box.width), height: percent(box.height) }} />)}
        </span>}
    </span>;
}

export function PageViewer({ entry, boxes, place, locale, onClose }: {
    entry: PageEntry; boxes: Box[]; place: number; locale: 'bn' | 'en'; onClose: () => void;
}) {
    const copy = pdfCopy[locale];
    const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
    const canvas = useRef<HTMLCanvasElement>(null);
    const close = useRef<HTMLButtonElement>(null);
    const title = copy.sheet + ' ' + new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(place);

    useEffect(() => {
        let stopped = false;
        let reader: PdfReader | null = null;
        async function show() {
            reader = await createReader();
            if (stopped) return;
            const page = await drawEntry(reader, entry, boxes, 110, 2_500_000);
            if (!stopped && canvas.current) {
                canvas.current.width = page.canvas.width;
                canvas.current.height = page.canvas.height;
                canvas.current.getContext('2d')?.drawImage(page.canvas, 0, 0);
                setState('ready');
            }
            releaseCanvas(page.canvas);
        }
        show().catch(() => { if (!stopped) setState('error'); }).finally(() => void reader?.close());

        return () => {
            stopped = true;
            void reader?.close();
        };
    }, [entry.id]);

    return (
        <Dialog wide labelledBy="pdf-viewer-title" initialFocus={close} onClose={onClose}>
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 p-3">
                <h2 id="pdf-viewer-title" className="min-w-0 font-semibold text-slate-900">{title} · <bdi className="wrap-anywhere font-normal">{entry.name}</bdi></h2>
                <button ref={close} type="button" onClick={onClose}
                    className="min-h-11 shrink-0 rounded-lg border border-slate-300 px-3 font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700"><IconLabel icon="close">{copy.close}</IconLabel></button>
            </div>
            <div className="bg-slate-100 p-3">
                {state === 'loading' && <p role="status" className="p-6 text-center text-sm text-slate-700">{copy.loadingPage}</p>}
                {state === 'error' && <p role="alert" className="p-6 text-center text-sm text-red-800">{copy.previewError}</p>}
                <canvas ref={canvas} role="img" aria-label={copy.pagePreview + ' ' + title}
                    className={state === 'ready' ? 'mx-auto block h-auto max-h-[70vh] w-auto max-w-full bg-white shadow' : 'hidden'} />
            </div>
        </Dialog>
    );
}
