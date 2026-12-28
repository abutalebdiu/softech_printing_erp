/**
 * M11 (FR 11-07): draws a received PDF in this browser with PDF.js. The file is a stranger's, so it is read in a worker
 * made for this one preview, only pixels reach the page (no script, form, link or font from the file), what is read and
 * drawn is limited, and closing the preview ends the worker. PDF.js is fetched only when a preview is asked for.
 */
import jbig2Url from 'pdfjs-dist/wasm/jbig2.wasm?url';
import openjpegUrl from 'pdfjs-dist/wasm/openjpeg.wasm?url';
import { PREVIEW_BYTE_LIMIT, PREVIEW_IMAGE_LIMIT, PREVIEW_SECONDS, previewScale, withDeadline } from './previewLimits';

export type PreviewFailure = 'password' | 'failed';

export class PreviewError extends Error {
    readonly code: PreviewFailure;

    constructor(code: PreviewFailure) {
        super(code);
        this.code = code;
    }
}

export type PdfPreviewFile = {
    pages: number;
    draw: (number: number, shownWidth: number) => Promise<HTMLCanvasElement>;
    close: () => void;
};

/** Scanned pages need these image decoders. PDF.js asks for them by name, and anything else is refused. */
class BundledDecoders {
    async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
        const url = filename === 'jbig2.wasm' ? jbig2Url : filename === 'openjpeg.wasm' ? openjpegUrl : null;
        if (url === null) throw new Error('Not bundled: ' + filename);
        const response = await fetch(url);
        if (!response.ok) throw new Error('Could not load ' + filename);

        return new Uint8Array(await response.arrayBuffer());
    }
}

/** Aborting the signal closes the preview at any stage. */
export async function openPdfPreview(url: string, signal: AbortSignal): Promise<PdfPreviewFile> {
    const response = await fetch(url, {
        signal,
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        // Says the page asked, so the server does not remember the file's address as the last page visited.
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    if (!response.ok || !response.headers.get('Content-Type')?.startsWith('application/pdf')) throw new PreviewError('failed');
    const data = new Uint8Array(await response.arrayBuffer());
    if (data.byteLength > PREVIEW_BYTE_LIMIT) throw new PreviewError('failed');

    const [pdfjs, { default: ReaderWorker }] = await Promise.all([
        import('pdfjs-dist/legacy/build/pdf.mjs'),
        import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker'),
    ]);
    signal.throwIfAborted();
    const worker = new ReaderWorker();
    const reader = new pdfjs.PDFWorker({ port: worker as unknown as null });
    const task = pdfjs.getDocument({
        data,
        worker: reader,
        enableXfa: false,
        disableFontFace: true,
        useSystemFonts: false,
        useWorkerFetch: false,
        BinaryDataFactory: BundledDecoders,
        maxImageSize: PREVIEW_IMAGE_LIMIT,
        verbosity: pdfjs.VerbosityLevel.ERRORS,
    });
    let closed = false;
    const close = () => {
        if (closed) return;
        closed = true;
        void task.destroy().catch(() => undefined);
        reader.destroy();
        worker.terminate();
    };
    signal.addEventListener('abort', close, { once: true });
    const limited = <T>(work: Promise<T>) => withDeadline(work, PREVIEW_SECONDS, close, () => document.hidden);

    try {
        const pdf = await limited(task.promise);

        return {
            pages: pdf.numPages,
            close,
            draw: (number, shownWidth) => limited((async () => {
                const page = await pdf.getPage(number);
                const size = page.getViewport({ scale: 1 });
                const viewport = page.getViewport({ scale: previewScale(size.width, size.height, shownWidth, window.devicePixelRatio) });
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.floor(viewport.width));
                canvas.height = Math.max(1, Math.floor(viewport.height));
                await page.render({ canvas, viewport }).promise;
                page.cleanup();

                return canvas;
            })()),
        };
    } catch (error) {
        close();
        throw new PreviewError((error as { name?: string })?.name === 'PasswordException' ? 'password' : 'failed');
    }
}
