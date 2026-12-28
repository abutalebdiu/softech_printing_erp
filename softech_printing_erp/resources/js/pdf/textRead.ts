/**
 * PDF to Word and Excel: reads the text of the chosen PDF pages in this browser, in a worker made for this one job.
 * PDF.js is fetched only when a conversion is asked for. Only text is read: no script runs, no image is decoded and
 * nothing is sent anywhere.
 */
import type { PDFPageProxy } from 'pdfjs-dist';
import { layoutFromItems, type PdfItem } from '../voterslip/pdfRows';
import { textLines, type TextLine } from './textLayout';

/** A page to read: its file, its place in that file and the turn the person gave it. Null stands for a picture page. */
export type TextSource = { file: File; index: number; rotation: number } | null;

type TextPiece = { str?: string; transform?: number[]; width?: number; height?: number };

/** The lines of one opened page. Positions are taken as the page is seen, so a turned page still reads left to right. */
export async function linesOfPage(page: PDFPageProxy, rotation: number): Promise<TextLine[]> {
    const view = page.getViewport({ scale: 1, rotation: (page.rotate + rotation) % 360 });
    const content = await page.getTextContent();
    const items: PdfItem[] = [];
    for (const piece of content.items as TextPiece[]) {
        if (typeof piece.str !== 'string' || !piece.transform) continue;
        const [x, y] = view.convertToViewportPoint(piece.transform[4], piece.transform[5]);
        items.push({
            text: piece.str,
            x,
            y: view.height - y,
            width: piece.width ?? 0,
            height: piece.height || Math.hypot(piece.transform[2], piece.transform[3]),
        });
    }

    return textLines(items, layoutFromItems(items));
}

/** The lines of each page, in the order asked for. A picture or scanned page has none. */
export async function readTextPages(sources: TextSource[], cancelled: () => boolean): Promise<TextLine[][]> {
    if (sources.every((source) => source === null)) return sources.map(() => []);

    const [pdfjs, { default: ReaderWorker }] = await Promise.all([
        import('pdfjs-dist/legacy/build/pdf.mjs'),
        import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker'),
    ]);
    const worker = new ReaderWorker();
    const reader = new pdfjs.PDFWorker({ port: worker as unknown as null });
    const tasks = new Map<File, ReturnType<typeof pdfjs.getDocument>>();

    try {
        const pages: TextLine[][] = [];
        for (const source of sources) {
            if (cancelled()) break;
            if (source === null) {
                pages.push([]);
                continue;
            }
            let task = tasks.get(source.file);
            if (!task) {
                task = pdfjs.getDocument({
                    data: new Uint8Array(await source.file.arrayBuffer()),
                    worker: reader,
                    enableXfa: false,
                    disableFontFace: true,
                    useSystemFonts: false,
                    useWorkerFetch: false,
                    verbosity: pdfjs.VerbosityLevel.ERRORS,
                });
                tasks.set(source.file, task);
            }
            const page = await (await task.promise).getPage(source.index + 1);
            pages.push(await linesOfPage(page, source.rotation));
            page.cleanup();
        }

        return pages;
    } finally {
        for (const task of tasks.values()) await task.destroy().catch(() => undefined);
        reader.destroy();
        worker.terminate();
    }
}
