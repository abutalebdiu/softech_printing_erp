/*
 * Where things go on a sheet of paper. Everything is in millimetres from the top left of the sheet. No browser code
 * here, so it can be tested on its own.
 */

export type Size = { width: number; height: number };
export type Box = Size & { x: number; y: number };
export type Segment = { from: { x: number; y: number }; to: { x: number; y: number } };

export const sheetPapers = {
    a4: { width: 210, height: 297 },
    a3: { width: 297, height: 420 },
    legal: { width: 215.9, height: 355.6 },
    '4r': { width: 101.6, height: 152.4 },
    '5r': { width: 127, height: 177.8 },
    '12x18': { width: 304.8, height: 457.2 },
    '13x19': { width: 330.2, height: 482.6 },
} satisfies Record<string, Size>;

export type PaperId = keyof typeof sheetPapers;

export const millimetrePoints = 72 / 25.4;

export function turned(size: Size): Size {
    return { width: size.height, height: size.width };
}

/** How many of a length fit in a row with a gap between them. A hair over, from rounding, still counts. */
export function countAlong(space: number, length: number, gap: number): number {
    return length > 0 ? Math.max(0, Math.floor((space + gap) / (length + gap) + 0.0001)) : 0;
}

export type Grid = { paper: Size; cell: Size; columns: number; rows: number; cellTurned: boolean; positions: Box[] };

/** The cards in rows and columns, the whole block in the middle of the sheet. */
function grid(paper: Size, cell: Size, margin: number, gap: number, cellTurned: boolean): Grid {
    let columns = countAlong(paper.width - 2 * margin, cell.width, gap);
    let rows = countAlong(paper.height - 2 * margin, cell.height, gap);
    if (columns === 0 || rows === 0) {
        columns = 0;
        rows = 0;
    }
    const left = (paper.width - columns * cell.width - (columns - 1) * gap) / 2;
    const top = (paper.height - rows * cell.height - (rows - 1) * gap) / 2;
    const positions = Array.from({ length: columns * rows }, (_, index) => ({
        x: left + (index % columns) * (cell.width + gap),
        y: top + Math.floor(index / columns) * (cell.height + gap),
        width: cell.width,
        height: cell.height,
    }));

    return { paper, cell, columns, rows, cellTurned, positions };
}

/** A card as large as the paper (a certificate on A4) has no margin to keep: one to a sheet. */
function alone(paper: Size, cell: Size, cellTurned: boolean): Grid | null {
    if (cell.width > paper.width + 0.5 || cell.height > paper.height + 0.5) return null;

    return { paper, cell, columns: 1, rows: 1, cellTurned, positions: [{ x: (paper.width - cell.width) / 2, y: (paper.height - cell.height) / 2, ...cell }] };
}

function most(grids: Grid[]): Grid {
    return grids.reduce((best, next) => next.positions.length > best.positions.length ? next : best);
}

/**
 * The layout that holds the most cards. `turnCard` also tries the card on its side, `turnPaper` the paper on its side.
 * The first way tried wins a draw, so nothing is turned without a gain.
 */
export function bestGrid(paper: Size, card: Size, options: { margin: number; gap: number; turnCard?: boolean; turnPaper?: boolean }): Grid {
    const papers = options.turnPaper ? [paper, turned(paper)] : [paper];
    const cards: [Size, boolean][] = options.turnCard ? [[card, false], [turned(card), true]] : [[card, false]];
    const ways = papers.flatMap((sheet) => cards.map(([cell, cellTurned]) => grid(sheet, cell, options.margin, options.gap, cellTurned)));
    const best = most(ways);
    if (best.positions.length > 0) return best;

    for (const sheet of papers) {
        for (const [cell, cellTurned] of cards) {
            const single = alone(sheet, cell, cellTurned);
            if (single) return single;
        }
    }

    return best;
}

/** The back of a sheet printed on both sides and turned over left to right: each place is mirrored. */
export function mirrored(box: Box, paper: Size): Box {
    return { ...box, x: paper.width - box.x - box.width };
}

const markLength = 5;
const markGap = 1.5;

/**
 * Cut marks in the margin around the whole block, at every line a knife follows. Nothing is drawn across the cards.
 * `bleed` keeps the marks clear of artwork that runs past the trim.
 */
export function cutMarks(positions: Box[], paper: Size, bleed = 0): Segment[] {
    if (!positions.length) return [];
    const edges = (values: number[]) => [...new Set(values.map((value) => Math.round(value * 100) / 100))];
    const xs = edges(positions.flatMap((box) => [box.x, box.x + box.width]));
    const ys = edges(positions.flatMap((box) => [box.y, box.y + box.height]));
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    const top = Math.min(...ys);
    const bottom = Math.max(...ys);
    const clear = bleed + markGap;
    const marks: Segment[] = [];
    const vertical = (x: number, from: number, to: number) => {
        if (to - from >= 1) marks.push({ from: { x, y: from }, to: { x, y: to } });
    };
    const horizontal = (y: number, from: number, to: number) => {
        if (to - from >= 1) marks.push({ from: { x: from, y }, to: { x: to, y } });
    };
    for (const x of xs) {
        vertical(x, Math.max(0, top - clear - markLength), Math.max(0, top - clear));
        vertical(x, Math.min(paper.height, bottom + clear), Math.min(paper.height, bottom + clear + markLength));
    }
    for (const y of ys) {
        horizontal(y, Math.max(0, left - clear - markLength), Math.max(0, left - clear));
        horizontal(y, Math.min(paper.width, right + clear), Math.min(paper.width, right + clear + markLength));
    }

    return marks;
}
