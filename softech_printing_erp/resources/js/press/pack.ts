/* Pictures of different sizes on as few sheets as a simple row-by-row packing needs. */
import type { Box, Size } from './layout.ts';

export type Wanted = Size & { key: string };
export type Packed = Box & { key: string; turned: boolean };
export type Packing = { pages: Packed[][]; left: string[] };
export type PackOptions = { margin: number; gap: number; rotate: boolean };

const slack = 0.01;

/**
 * Rows from the top, the tallest first; a new sheet when a row no longer fits. A picture as large as the paper gets a
 * sheet of its own without a margin, and one larger than the paper is left out and named.
 */
export function pack(wanted: Wanted[], paper: Size, options: PackOptions): Packing {
    const inside = { width: paper.width - 2 * options.margin, height: paper.height - 2 * options.margin };
    const fits = (size: Size, space: Size) => size.width <= space.width + slack && size.height <= space.height + slack;
    const pages: Packed[][] = [];
    const single: Packed[][] = [];
    const left: string[] = [];
    let x = 0;
    let y = 0;
    let row = 0;

    for (const item of [...wanted].sort((a, b) => b.height - a.height || b.width - a.width)) {
        const upright = { width: item.width, height: item.height };
        const sideways = { width: item.height, height: item.width };
        let size = upright;
        let turned = false;
        if (!fits(upright, inside) && options.rotate && fits(sideways, inside)) {
            size = sideways;
            turned = true;
        }
        if (!fits(size, inside)) {
            const whole = fits(upright, paper) ? upright : options.rotate && fits(sideways, paper) ? sideways : null;
            if (!whole) {
                left.push(item.key);
                continue;
            }
            single.push([{ key: item.key, turned: whole !== upright, x: (paper.width - whole.width) / 2, y: (paper.height - whole.height) / 2, ...whole }]);
            continue;
        }

        if (!pages.length) {
            pages.push([]);
            x = options.margin;
            y = options.margin;
            row = 0;
        }
        const room = options.margin + inside.width - x;
        if (size.width > room + slack) {
            // Turning it may still fill the end of this row, when it is no taller than the row.
            const other = turned ? upright : sideways;
            if (options.rotate && other.width <= room + slack && other.height <= row + slack) {
                size = other;
                turned = !turned;
            } else {
                x = options.margin;
                y += row + options.gap;
                row = 0;
            }
        }
        if (y + size.height > options.margin + inside.height + slack) {
            pages.push([]);
            x = options.margin;
            y = options.margin;
            row = 0;
        }
        pages[pages.length - 1].push({ key: item.key, turned, x, y, ...size });
        x += size.width + options.gap;
        row = Math.max(row, size.height);
    }

    return { pages: [...single, ...pages], left };
}
