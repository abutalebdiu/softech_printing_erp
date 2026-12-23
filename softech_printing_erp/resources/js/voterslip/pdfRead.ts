/**
 * M09 voter slip: reads the text of a PDF list in this browser. The file is read from memory, in a worker made for
 * this one file, and nothing is sent anywhere. PDF.js is fetched only when a PDF is chosen. Only text is read: no
 * script runs, no image is decoded and no network request is made by the reader.
 */
import { LIMITS } from './model';
import { layoutFromItems, type Line, type PdfItem } from './pdfRows';

export type PdfFailure = 'password' | 'damaged' | 'noText' | 'stopped';

export class PdfReadError extends Error {
    readonly code: PdfFailure;

    constructor(code: PdfFailure) {
        super(code);
        this.code = code;
    }
}

export type PdfLines = {
    lines: string[][];
    /** The same lines with the place of each cell, page by page, for lists that are not a plain table. */
    layout: Line[][];
    pages: number;
    /** How many pieces of text the whole PDF held. A scan with only a page number on each page holds about one per page. */
    pieces: number;
    /** True when reading stopped before the last page because the lines already passed what a list may hold. */
    truncated: boolean;
};

/** Lines past this many stop the reading. A row may take several lines, so this is wider than the row limit. */
const LINE_LIMIT = LIMITS.rows * 3;

type TextPiece = { str?: string; transform?: number[]; width?: number; height?: number };

export async function readPdf(file: File, progress: (page: number, pages: number) => void, cancelled: () => boolean): Promise<PdfLines> {
    const [pdfjs, { default: ReaderWorker }] = await Promise.all([
        import('pdfjs-dist/legacy/build/pdf.mjs'),
        import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker'),
    ]);
    const worker = new ReaderWorker();
    const reader = new pdfjs.PDFWorker({ port: worker as unknown as null });
    const bytes = new Uint8Array(await file.arrayBuffer());
    const task = pdfjs.getDocument({
        data: bytes,
        worker: reader,
        enableXfa: false,
        disableFontFace: true,
        useSystemFonts: false,
        useWorkerFetch: false,
        verbosity: pdfjs.VerbosityLevel.ERRORS,
    });

    try {
        const document = await task.promise;
        const lines: string[][] = [];
        const layout: Line[][] = [];
        let pieces = 0;
        let truncated = false;
        for (let number = 1; number <= document.numPages; number++) {
            if (cancelled()) throw new PdfReadError('stopped');
            progress(number, document.numPages);
            const page = await document.getPage(number);
            const content = await page.getTextContent();
            const items: PdfItem[] = [];
            for (const piece of content.items as TextPiece[]) {
                if (typeof piece.str !== 'string' || !piece.transform) continue;
                items.push({
                    text: piece.str,
                    x: piece.transform[4],
                    y: piece.transform[5],
                    width: piece.width ?? 0,
                    height: piece.height || Math.hypot(piece.transform[2], piece.transform[3]),
                });
            }
            pieces += items.length;
            const found = layoutFromItems(items);
            layout.push(found);
            for (const line of found) lines.push(line.cells.map((cell) => cell.text));
            page.cleanup();
            if (lines.length > LINE_LIMIT) {
                truncated = number < document.numPages;
                break;
            }
        }
        if (pieces === 0) throw new PdfReadError('noText');

        return { lines, layout, pages: document.numPages, pieces, truncated };
    } catch (error) {
        if (error instanceof PdfReadError) throw error;
        throw new PdfReadError((error as { name?: string })?.name === 'PasswordException' ? 'password' : 'damaged');
    } finally {
        await task.destroy().catch(() => undefined);
        reader.destroy();
        worker.terminate();
    }
}
