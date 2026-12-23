/**
 * The decisions of the image compression tool (FR-36-03) that need no browser: how large the picture becomes, which
 * quality fits a size limit, and how the result is named. The encoder is passed in, so this can be tested in Node.
 */
export const LONGEST_SIDES = [4000, 3000, 2000, 1600, 1200, 800] as const;
export const QUALITY = { min: 30, max: 95, standard: 75 };
export const LIMIT_KB = { min: 10, max: 20000 };
export const SHRINK_STEP = 0.8;
export const SHRINK_ROUNDS = 5;

/** The size after capping the longest side. A picture is never made larger. */
export function targetSize(width: number, height: number, longest: number | null): { width: number; height: number } {
    const scale = longest === null ? 1 : Math.min(1, longest / Math.max(width, height));

    return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function shrunk(size: { width: number; height: number }): { width: number; height: number } {
    return { width: Math.max(1, Math.round(size.width * SHRINK_STEP)), height: Math.max(1, Math.round(size.height * SHRINK_STEP)) };
}

export type Fitted<T> = { result: T; quality: number; fits: boolean };

/**
 * The highest JPEG quality (5 to 95) whose result is no larger than `limit` bytes. When even quality 5 is too large, the
 * quality 5 result comes back marked as not fitting.
 */
export async function fitToLimit<T extends { size: number }>(encode: (quality: number) => Promise<T>, limit: number): Promise<Fitted<T>> {
    const best = await encode(95);
    if (best.size <= limit) return { result: best, quality: 95, fits: true };
    const worst = await encode(5);
    if (worst.size > limit) return { result: worst, quality: 5, fits: false };

    let accepted: Fitted<T> = { result: worst, quality: 5, fits: true };
    let low = 5;
    let high = 94;
    while (low < high) {
        const quality = Math.ceil((low + high) / 2);
        const current = await encode(quality);
        if (current.size <= limit) {
            accepted = { result: current, quality, fits: true };
            low = quality;
        } else {
            high = quality - 1;
        }
    }

    return accepted;
}

/** Whole percent saved, rounded down so that 100 is never shown for a file that still has bytes. A result larger than the original saves nothing. */
export function savedPercent(original: number, now: number): number {
    if (original <= 0 || now >= original) return 0;

    return Math.floor(((original - now) / original) * 100);
}

/** A digits-only value inside a range, accepting Bangla digits, or null. */
export function wholeNumber(raw: string, min: number, max: number): number | null {
    const ascii = raw.trim().replace(/[০-৯]/g, (digit) => String('০১২৩৪৫৬৭৮৯'.indexOf(digit)));
    if (!/^[0-9]{1,6}$/.test(ascii)) return null;
    const number = Number(ascii);

    return number >= min && number <= max ? number : null;
}

export function outputName(original: string, width: number, height: number): string {
    const base = original.replace(/\.[^.]+$/, '').replace(/[^\w\u0980-\u09FF-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'photo';

    return `${base}-${width}x${height}.jpg`;
}
