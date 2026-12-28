/**
 * Reads the text of a page image with Tesseract, entirely in the browser. The library, its worker, the WebAssembly core
 * and the language data come from this site (public/ocr) and are fetched only when a person asks for a reading.
 */
export const ocrLanguages = { both: 'ben+eng', ben: 'ben', eng: 'eng' } as const;
export type OcrLanguage = keyof typeof ocrLanguages;
export type OcrStage = 'preparing' | 'reading';

/** `base` is the address of public/ocr as the server sees it, so a site in a subdirectory works. */
export function ocrPaths(base: string) {
    const root = base.replace(/\/+$/, '');
    return { workerPath: root + '/engine/worker.min.js', corePath: root + '/engine', langPath: root + '/lang' };
}

export function readPageText(image: Blob, language: OcrLanguage, base: string, report: (stage: OcrStage, progress: number) => void) {
    let cancelled = false;
    let stop: (() => void) | null = null;

    async function read() {
        const { default: tesseract } = await import('tesseract.js');
        if (cancelled) return null;
        let fail: (reason: unknown) => void = () => {};
        // A failed download of the language data does not settle createWorker; only the error handler hears of it.
        const failure = new Promise<never>((_, reject) => { fail = reject; });
        const starting = tesseract.createWorker(ocrLanguages[language], tesseract.OEM.LSTM_ONLY, {
            ...ocrPaths(base),
            cachePath: 'tessdata-fast',
            errorHandler: (reason) => fail(reason),
            logger: ({ status, progress }) => {
                if (!cancelled) report(status === 'recognizing text' ? 'reading' : 'preparing', progress);
            },
        });
        const worker = await Promise.race([starting, failure]);
        stop = () => void worker.terminate();
        try {
            if (cancelled) return null;
            // Let Tesseract find columns and paragraphs; its own default treats the page as one block of text.
            await Promise.race([worker.setParameters({ tessedit_pageseg_mode: tesseract.PSM.AUTO }), failure]);
            const { data } = await Promise.race([worker.recognize(image), failure]);
            return { text: data.text.trim(), confidence: data.confidence };
        } finally {
            stop();
        }
    }

    return {
        result: read(),
        cancel() {
            cancelled = true;
            stop?.();
        },
    };
}
