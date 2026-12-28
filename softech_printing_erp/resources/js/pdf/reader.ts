/**
 * Opens PDF files with PDF.js to draw their pages and read their text, in this browser, in one worker. PDF.js is
 * fetched only when a reader is made. No script of a file runs and nothing is sent anywhere. Close it when done.
 */
import type { PDFDocumentLoadingTask, PDFPageProxy } from 'pdfjs-dist';
import { canvasLimits, renderScale } from './pictures';
import { linesOfPage } from './textRead';
import type { TextLine } from './textLayout';

export type DrawnPage = {
    canvas: HTMLCanvasElement;
    /** The size of the page as shown, in points. */
    width: number;
    height: number;
    /** True when the page was too large to draw at the asked resolution. */
    reduced: boolean;
};

export type PdfReader = {
    count(file: Blob): Promise<number>;
    lines(file: Blob, index: number): Promise<TextLine[]>;
    /** The page drawn on white, turned by `rotation` degrees beyond its own turn. The caller frees the canvas. */
    draw(file: Blob, index: number, rotation: number, dpi: number, maxPixels?: number): Promise<DrawnPage>;
    close(): Promise<void>;
};

export function releaseCanvas(canvas: HTMLCanvasElement) {
    canvas.width = 0;
    canvas.height = 0;
}

export async function createReader(): Promise<PdfReader> {
    const [pdfjs, { default: ReaderWorker }, { BundledPdfData }] = await Promise.all([
        import('pdfjs-dist/legacy/build/pdf.mjs'),
        import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker'),
        import('./pdfData'),
    ]);
    const worker = new ReaderWorker();
    const shared = new pdfjs.PDFWorker({ port: worker as unknown as null });
    const tasks = new Map<Blob, Promise<PDFDocumentLoadingTask>>();
    let closed = false;

    async function open(file: Blob) {
        if (closed) throw new Error('closed');
        let task = tasks.get(file);
        if (!task) {
            task = file.arrayBuffer().then((bytes) => pdfjs.getDocument({
                data: new Uint8Array(bytes),
                worker: shared,
                enableXfa: false,
                useSystemFonts: false,
                useWorkerFetch: false,
                BinaryDataFactory: BundledPdfData,
                verbosity: pdfjs.VerbosityLevel.ERRORS,
            }));
            tasks.set(file, task);
        }

        return (await task).promise;
    }

    async function withPage<T>(file: Blob, index: number, use: (page: PDFPageProxy) => Promise<T>): Promise<T> {
        const page = await (await open(file)).getPage(index + 1);
        try {
            return await use(page);
        } finally {
            page.cleanup();
        }
    }

    return {
        count: async (file) => (await open(file)).numPages,
        lines: (file, index) => withPage(file, index, (page) => linesOfPage(page, 0)),
        draw: (file, index, rotation, dpi, maxPixels = canvasLimits.pixels) => withPage(file, index, async (page) => {
            const turn = (page.rotate + rotation) % 360;
            const points = page.getViewport({ scale: 1, rotation: turn });
            const { scale, reduced } = renderScale(points.width, points.height, dpi, maxPixels);
            const viewport = page.getViewport({ scale, rotation: turn });
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.floor(viewport.width));
            canvas.height = Math.max(1, Math.floor(viewport.height));
            try {
                await page.render({ canvas, viewport, background: '#ffffff' }).promise;
            } catch (error) {
                releaseCanvas(canvas);
                throw error;
            }

            return { canvas, width: points.width, height: points.height, reduced };
        }),
        close: async () => {
            if (closed) return;
            closed = true;
            for (const task of tasks.values()) await task.then((loading) => loading.destroy()).catch(() => undefined);
            shared.destroy();
            worker.terminate();
        },
    };
}
