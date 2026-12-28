/**
 * Comparing two PDFs (FR-06-14), page by page: the words of the text, and the pixels of the drawn pages. It works on
 * plain strings and RGBA bytes and keeps no value import from another file, so it is tested without a browser.
 */

/** A place where the two pages differ, with a few unchanged words on each side to find it by. */
export type Change = { before: string[]; removed: string[]; added: string[]; after: string[] };

export type WordDifference = { removed: number; added: number; changes: Change[] };

/** Past this many words on one page (after the equal start and end are set aside) words are not matched up. */
export const WORD_LIMIT = 5000;

/** The words of a page, in reading order. Unicode is normalised so that the same Bangla letters compare equal. */
export function pageWords(lines: { cells: { text: string }[] }[]): string[] {
    return lines.flatMap((line) => line.cells.flatMap((cell) => cell.text.normalize('NFC').split(/\s+/))).filter((word) => word !== '');
}

/**
 * The words removed from the first page and added in the second, found through their longest common run.
 * Returns null when the differing part is too long to match up.
 */
export function wordDifference(first: string[], second: string[], context = 4): WordDifference | null {
    let start = 0;
    while (start < first.length && start < second.length && first[start] === second[start]) start++;
    let end = 0;
    while (end < first.length - start && end < second.length - start && first[first.length - 1 - end] === second[second.length - 1 - end]) end++;

    const a = first.slice(start, first.length - end);
    const b = second.slice(start, second.length - end);
    if (a.length > WORD_LIMIT || b.length > WORD_LIMIT) return null;

    // lengths[i][j] is the length of the longest common run of a from i on and b from j on, kept as one long row.
    const row = b.length + 1;
    const lengths = new Uint16Array((a.length + 1) * row);
    for (let i = a.length - 1; i >= 0; i--) {
        for (let j = b.length - 1; j >= 0; j--) {
            lengths[i * row + j] = a[i] === b[j]
                ? lengths[(i + 1) * row + j + 1] + 1
                : Math.max(lengths[(i + 1) * row + j], lengths[i * row + j + 1]);
        }
    }

    const changes: Change[] = [];
    let removed = 0;
    let added = 0;
    let open: Change | null = null;
    let i = 0;
    let j = 0;
    while (i < a.length || j < b.length) {
        if (i < a.length && j < b.length && a[i] === b[j]) {
            open = null;
            i++;
            j++;
            continue;
        }
        if (!open) {
            const at = start + i;
            open = { before: first.slice(Math.max(0, at - context), at), removed: [], added: [], after: [] };
            changes.push(open);
        }
        if (j >= b.length || (i < a.length && lengths[(i + 1) * row + j] >= lengths[i * row + j + 1])) {
            open.removed.push(a[i++]);
            removed++;
        } else {
            open.added.push(b[j++]);
            added++;
        }
        open.after = first.slice(start + i, start + i + context);
    }

    return { removed, added, changes };
}

/** How far two channels must be apart to count. It passes over the faint noise of anti-aliasing and JPEG. */
export const TOLERANCE = 32;

const REMOVED = [220, 38, 38];
const ADDED = [29, 78, 216];

export type PixelDifference = { changed: number; image: Uint8ClampedArray<ArrayBuffer> };

/**
 * Compares two RGBA pictures of the same size. The returned picture is the second page, faded, with every differing
 * pixel (and its neighbours, so that a thin stroke can be seen) painted: red where the first page is darker, blue
 * where the second is.
 */
export function pixelDifference(first: Uint8ClampedArray, second: Uint8ClampedArray, width: number, height: number): PixelDifference {
    const image = new Uint8ClampedArray(width * height * 4);
    const marks = new Uint8Array(width * height);
    let changed = 0;
    for (let pixel = 0, at = 0; pixel < width * height; pixel++, at += 4) {
        const light = 0.299 * second[at] + 0.587 * second[at + 1] + 0.114 * second[at + 2];
        image[at] = image[at + 1] = image[at + 2] = 255 - (255 - light) * 0.35;
        image[at + 3] = 255;
        if (Math.abs(first[at] - second[at]) <= TOLERANCE && Math.abs(first[at + 1] - second[at + 1]) <= TOLERANCE
            && Math.abs(first[at + 2] - second[at + 2]) <= TOLERANCE) continue;
        changed++;
        const before = 0.299 * first[at] + 0.587 * first[at + 1] + 0.114 * first[at + 2];
        marks[pixel] = before < light ? 1 : 2;
    }

    if (changed) {
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const mark = marks[y * width + x];
                if (!mark) continue;
                const [red, green, blue] = mark === 1 ? REMOVED : ADDED;
                for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++) {
                    for (let column = Math.max(0, x - 1); column <= Math.min(width - 1, x + 1); column++) {
                        const at = (row * width + column) * 4;
                        image[at] = red;
                        image[at + 1] = green;
                        image[at + 2] = blue;
                    }
                }
            }
        }
    }

    return { changed, image };
}

export type PageResult = {
    /** The page number, counted from 1. */
    number: number;
    only: 'first' | 'second' | null;
    /** Null when a page is missing or its text is too long to match up. */
    text: WordDifference | null;
    hasText: boolean;
    /** The share (0 to 1) of pixels that differ. */
    changedShare: number;
    sizeDiffers: boolean;
};

export function textDiffers(page: PageResult): boolean {
    return page.text !== null && page.text.removed + page.text.added > 0;
}

/** A page is the same only if it exists in both, has the same words and size, and no pixel differs. */
export function pageDiffers(page: PageResult): boolean {
    return page.only !== null || page.text === null || textDiffers(page) || page.changedShare > 0 || page.sizeDiffers;
}
