/** PDF pages as pictures (FR-06-07): sizes, limits and file names. It keeps no value import, so it is tested alone. */

export type PictureFormat = 'png' | 'jpg';

export type PictureQuality = 'screen' | 'print' | 'sharp';

export const pictureDpi: Record<PictureQuality, number> = { screen: 96, print: 150, sharp: 300 };

/** A canvas larger than this fails on many phones. */
export const canvasLimits = { pixels: 16_000_000, edge: 8000 };

/** The pictures of one download are held in memory together. */
export const PICTURE_BYTES = 250 * 1024 * 1024;

/**
 * Canvas pixels for each PDF point (1/72 inch) of a page of this size. A page too large for a canvas at the asked
 * resolution is drawn smaller, and `reduced` says so.
 */
export function renderScale(width: number, height: number, dpi: number, maxPixels = canvasLimits.pixels, maxEdge = canvasLimits.edge): { scale: number; reduced: boolean } {
    const asked = dpi / 72;
    const scale = Math.min(asked, Math.sqrt(maxPixels / (width * height)), maxEdge / Math.max(width, height));

    return { scale, reduced: scale < asked };
}

/** "page-007.png". The number is the page's place in the download, with leading noughts so that files sort in order. */
export function pictureName(place: number, format: PictureFormat): string {
    return 'page-' + String(place).padStart(3, '0') + '.' + format;
}
