/* The order pages take on a folded booklet and on N-up sheets. Page numbers count from 1. */

export type Binding = 'left' | 'right';
export type Flow = 'row' | 'column';
export type BookletSheet = { front: [number, number]; back: [number, number] };

export const nupGrids = {
    '2': { columns: 2, rows: 1 },
    '4': { columns: 2, rows: 2 },
    '6': { columns: 2, rows: 3 },
    '9': { columns: 3, rows: 3 },
    '16': { columns: 4, rows: 4 },
};

export type PerSide = keyof typeof nupGrids;

/**
 * Saddle stitch: the outermost sheet carries the last and the first page, and so on inwards. The page count is padded to
 * a multiple of four; a number above the real count is a blank page. Each face is given left then right, for printing
 * both sides with the paper turned over its short edge. A right binding (Arabic) mirrors every face.
 */
export function bookletSheets(total: number, binding: Binding = 'left'): BookletSheet[] {
    const padded = Math.ceil(total / 4) * 4;

    return Array.from({ length: padded / 4 }, (_, index) => {
        const front: [number, number] = [padded - index * 2, index * 2 + 1];
        const back: [number, number] = [index * 2 + 2, padded - index * 2 - 1];

        return binding === 'left' ? { front, back } : { front: [front[1], front[0]], back: [back[1], back[0]] };
    });
}

/** Each side's places from the top left, row by row, holding the page that goes there (0 for an empty place). */
export function nupSides(total: number, per: PerSide, flow: Flow = 'row'): number[][] {
    const { columns, rows } = nupGrids[per];
    const size = columns * rows;

    return Array.from({ length: Math.ceil(total / size) }, (_, side) => Array.from({ length: size }, (_, place) => {
        const offset = flow === 'row' ? place : (place % columns) * rows + Math.floor(place / columns);
        const page = side * size + offset + 1;

        return page <= total ? page : 0;
    }));
}
