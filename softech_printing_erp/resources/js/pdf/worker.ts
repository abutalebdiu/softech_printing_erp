/**
 * Fetches what PDF.js's worker is made from, and gives a function that starts one of this site's own. Every reader of a
 * PDF starts its worker here, and ends it when it is done.
 */
export async function loadPdfWorker(): Promise<() => Worker> {
    // The development server is another origin, and a browser starts a worker only from the page's own. There the
    // worker is a blob of this origin that imports the script from that server. The built app has no such step.
    if (import.meta.env.DEV) {
        const { default: path } = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
        const script = 'import ' + JSON.stringify(new URL(path, import.meta.url).href) + ';';

        return () => {
            const blob = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
            const worker = new Worker(blob, { type: 'module' });
            URL.revokeObjectURL(blob);

            return worker;
        };
    }
    const { default: PdfWorker } = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker');

    return () => new PdfWorker();
}
