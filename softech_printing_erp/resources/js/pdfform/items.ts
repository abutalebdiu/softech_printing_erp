/* What a person puts on a PDF form, and cleaning a photographed signature or seal. No browser code. */

export type ItemKind = 'text' | 'check' | 'date' | 'sign' | 'image';

export type Item = {
    id: number;
    kind: ItemKind;
    /** Counted from 0. */
    page: number;
    /** The top left corner, as shares of the page as it is shown. */
    x: number;
    y: number;
    text: string;
    /** Letter height in points; for an image its width as a percentage of the page. */
    size: number;
    bold: boolean;
    color: string;
    /** Which uploaded picture an image item shows. */
    picture?: number;
};

export const itemColors = ['#10254d', '#174ea6', '#111111', '#9b1c1c'];
export const sizeLimits = { text: { min: 6, max: 48 }, image: { min: 4, max: 60 } };

export function newItem(id: number, kind: ItemKind, page: number, text: string, picture?: number): Item {
    return {
        id, kind, page, x: 0.4, y: 0.45, text, picture, bold: false, color: kind === 'sign' ? '#174ea6' : '#10254d',
        size: kind === 'image' ? 20 : kind === 'sign' ? 24 : kind === 'check' ? 16 : 12,
    };
}

/** A new item is set below whatever already lies where it would appear, so that none hides another. */
export function freeSpot(items: Item[], item: Item): Item {
    let { y } = item;
    while (y < 0.95 && items.some((other) => other.page === item.page && Math.abs(other.x - item.x) < 0.05 && Math.abs(other.y - y) < 0.03)) {
        y += 0.04;
    }

    return moved(item, item.x, y);
}

/** Keeps a moved item's corner on the page. */
export function moved(item: Item, x: number, y: number): Item {
    return { ...item, x: Math.min(0.98, Math.max(0, x)), y: Math.min(0.99, Math.max(0, y)) };
}

export type Ink = { x: number; y: number; width: number; height: number };

/**
 * Makes the paper of a photographed signature or seal see-through, keeping the ink's own colour. The paper's
 * brightness is read from the picture, as a photo of white paper is rarely white. Returns where the ink is, or null
 * when there is none.
 */
export function clearPaper(rgba: Uint8ClampedArray, width: number, height: number): Ink | null {
    const total = width * height;
    const light = new Uint8Array(total);
    const counts = new Array<number>(256).fill(0);
    for (let index = 0; index < total; index++) {
        const at = index * 4;
        const value = Math.round(0.2126 * rgba[at] + 0.7152 * rgba[at + 1] + 0.0722 * rgba[at + 2]);
        light[index] = value;
        counts[value]++;
    }
    let seen = 0;
    let paper = 255;
    for (let value = 0; value < 256; value++) {
        seen += counts[value];
        if (seen >= total * 0.7) {
            paper = value;
            break;
        }
    }

    const clear = paper * 0.86;
    const solid = paper * 0.62;
    let left = width;
    let top = height;
    let right = -1;
    let bottom = -1;
    for (let index = 0; index < total; index++) {
        const share = Math.min(1, Math.max(0, (clear - light[index]) / (clear - solid || 1)));
        const alpha = Math.round(rgba[index * 4 + 3] * share);
        rgba[index * 4 + 3] = alpha;
        if (alpha > 60) {
            const x = index % width;
            const y = (index - x) / width;
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
        }
    }

    return right < left ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}
