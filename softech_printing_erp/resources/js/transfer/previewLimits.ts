/** The limits on showing a PDF that a stranger sent: how much is read, how much is drawn and how long it may take. */
export const PREVIEW_PAGE_LIMIT = 20;
/** A little above what an upload link accepts for one file. */
export const PREVIEW_BYTE_LIMIT = 21 * 1024 * 1024;
export const PREVIEW_PIXEL_LIMIT = 4_000_000;
export const PREVIEW_SIDE_LIMIT = 4096;
/** A picture inside the PDF larger than this is left out. An A4 scan at 600 dpi is about 35 million pixels. */
export const PREVIEW_IMAGE_LIMIT = 45_000_000;
export const PREVIEW_SECONDS = 30;

/**
 * The scale to draw a page at: sharp on the screen it is shown on, still readable when enlarged on a phone, and never
 * a larger canvas than the limits allow, whatever size the PDF says its page is.
 */
export function previewScale(pageWidth: number, pageHeight: number, shownWidth: number, pixelRatio: number): number {
    const wanted = (Math.max(shownWidth, 500) * Math.min(Math.max(pixelRatio, 1), 2)) / pageWidth;

    return Math.min(wanted, Math.sqrt(PREVIEW_PIXEL_LIMIT / (pageWidth * pageHeight)), PREVIEW_SIDE_LIMIT / pageWidth, PREVIEW_SIDE_LIMIT / pageHeight);
}

/** The scale to draw a page at for paper: `longSide` dots along its longer side, within the same canvas limits. */
export function printScale(pageWidth: number, pageHeight: number, longSide: number): number {
    return Math.min(longSide / Math.max(pageWidth, pageHeight), Math.sqrt(PREVIEW_PIXEL_LIMIT / (pageWidth * pageHeight)), PREVIEW_SIDE_LIMIT / pageWidth, PREVIEW_SIDE_LIMIT / pageHeight);
}

/**
 * Gives up on work that takes too long, calling `onLate` so that whatever is doing it can be stopped. Time while the
 * tab is hidden is not counted, because the browser does not draw then.
 */
export function withDeadline<T>(work: Promise<T>, seconds: number, onLate: () => void, hidden: () => boolean): Promise<T> {
    return new Promise((resolve, reject) => {
        let waited = 0;
        const timer = setInterval(() => {
            if (hidden() || ++waited !== seconds) return;
            clearInterval(timer);
            onLate();
            reject(new Error('Took too long.'));
        }, 1000);
        work.then(
            (value) => {
                clearInterval(timer);
                resolve(value);
            },
            (error: unknown) => {
                clearInterval(timer);
                reject(error);
            },
        );
    });
}
