/* Cutting a poster into pages that overlap, so they can be pasted together. Millimetres. */
import { turned, type Box, type Size } from './layout.ts';

export type Tile = Box & { column: number; row: number; label: string };
export type Tiling = { paper: Size; window: Size; landscape: boolean; columns: number; rows: number; tiles: Tile[] };

export const posterMargin = 5;

function along(length: number, window: number, overlap: number): number {
    return Math.max(1, Math.ceil((length - overlap) / (window - overlap) - 0.0001));
}

function way(poster: Size, paper: Size, landscape: boolean, overlap: number, margin: number): Tiling {
    const sheet = landscape ? turned(paper) : paper;
    const window = { width: sheet.width - 2 * margin, height: sheet.height - 2 * margin };
    const columns = along(poster.width, window.width, overlap);
    const rows = along(poster.height, window.height, overlap);
    const tiles = Array.from({ length: columns * rows }, (_, index) => {
        const column = index % columns;
        const row = Math.floor(index / columns);
        const x = column * (window.width - overlap);
        const y = row * (window.height - overlap);

        return {
            column, row, x, y, label: String.fromCharCode(65 + (row % 26)) + (column + 1),
            width: Math.min(window.width, poster.width - x), height: Math.min(window.height, poster.height - y),
        };
    });

    return { paper: sheet, window, landscape, columns, rows, tiles };
}

/** Both ways round are tried, and the one that needs fewer pages is used. */
export function tiling(poster: Size, paper: Size, overlap: number, margin = posterMargin): Tiling {
    const upright = way(poster, paper, false, overlap, margin);
    const sideways = way(poster, paper, true, overlap, margin);

    return sideways.tiles.length < upright.tiles.length ? sideways : upright;
}

/** A poster at most a tenth smaller that drops a whole row or column of pages, or null. */
export function smallerPoster(poster: Size, paper: Size, overlap: number, margin = posterMargin): (Size & { pages: number }) | null {
    const best = tiling(poster, paper, overlap, margin);
    // What `count` pages cover in one direction.
    const reach = (count: number, window: number) => count * (window - overlap) + overlap;
    const factors = [reach(best.columns - 1, best.window.width) / poster.width, reach(best.rows - 1, best.window.height) / poster.height];
    const found = factors
        .filter((factor) => factor >= 0.9 && factor < 1)
        .map((factor) => ({ width: Math.floor(poster.width * factor), height: Math.floor(poster.height * factor) }))
        .map((size) => ({ ...size, pages: tiling(size, paper, overlap, margin).tiles.length }))
        .filter((size) => size.pages < best.tiles.length)
        .sort((a, b) => b.width - a.width);

    return found[0] ?? null;
}
