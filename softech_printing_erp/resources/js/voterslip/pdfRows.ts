/**
 * M09 voter slip: turns the text pieces of a PDF page into table rows. The PDF itself is read in pdfRead.ts. This file
 * only works on positions and text, so it is tested without a PDF. It keeps no value import from another file.
 */
export type PdfItem = { text: string; x: number; y: number; width: number; height: number };

/** Pieces whose baselines differ by less than this share of their height sit on one line. */
const SAME_LINE = 0.5;
/** A gap wider than this share of the text height is a space between words. Narrower pieces touch. */
const SPACE_GAP = 0.12;
/** A gap wider than this share of the text height leaves a cell and starts the next one. */
const CELL_GAP = 1;
/** A left edge that cells start at on this many lines of a page is where a column begins. */
const COLUMN_LINES = 5;
/** A piece this close to a column's left edge begins there. */
const COLUMN_EDGE = 0.5;

const squeeze = (text: string) => text.replace(/\s+/g, ' ').trim();

/** One cell of a line: its text and where it starts on the page. */
export type Cell = { text: string; x: number };
/** One line of a page: the height it sits at (larger is higher up) and its cells, left to right. */
export type Line = { y: number; cells: Cell[] };

/** The left edges that cells start at on many lines: where the columns of the page begin. */
function columnStarts(lines: Line[]): number[] {
    const starts = lines.flatMap((line) => line.cells.map((cell) => cell.x)).sort((a, b) => a - b);
    const columns: number[] = [];
    let from = 0;
    for (let at = 1; at <= starts.length; at++) {
        if (at < starts.length && starts[at] - starts[from] <= COLUMN_EDGE) continue;
        if (at - from >= COLUMN_LINES) columns.push(starts[from]);
        from = at;
    }

    return columns;
}

/**
 * The lines of one page, top to bottom, each split into cells where the gap between two pieces is wide. Pieces are put
 * in order by position, because many PDFs write a whole column before the next.
 *
 * With `splitColumns`, a piece that begins where a column of the page begins also starts a new cell, however narrow the
 * gap before it: a long line in a Commission list reaches nearly to the next voter's column.
 */
export function layoutFromItems(items: PdfItem[], { splitColumns = false }: { splitColumns?: boolean } = {}): Line[] {
    const pieces = items.filter((item) => item.text.trim() !== '' && Number.isFinite(item.x) && Number.isFinite(item.y));
    if (pieces.length === 0) return [];

    const found = linesOf(pieces, []);
    const columns = splitColumns ? columnStarts(found) : [];

    return columns.length === 0 ? found : linesOf(pieces, columns);
}

function linesOf(pieces: PdfItem[], columns: number[]): Line[] {
    const heightOf = (item: PdfItem) => (item.height > 0 ? item.height : 10);
    const lines: PdfItem[][] = [];
    for (const item of [...pieces].sort((a, b) => b.y - a.y || a.x - b.x)) {
        const line = lines[lines.length - 1];
        if (line && Math.abs(item.y - line[0].y) <= SAME_LINE * Math.max(heightOf(item), heightOf(line[0]))) line.push(item);
        else lines.push([item]);
    }

    const found: Line[] = [];
    for (const line of lines) {
        const cells: Cell[] = [];
        let text = '';
        let start = 0;
        let previous: PdfItem | null = null;
        for (const item of [...line].sort((a, b) => a.x - b.x)) {
            if (previous === null) {
                text = item.text;
                start = item.x;
            } else {
                const gap = item.x - (previous.x + previous.width);
                const size = Math.max(heightOf(previous), heightOf(item));
                const nextColumn = gap > SPACE_GAP * size && columns.some((x) => Math.abs(item.x - x) <= COLUMN_EDGE);
                if (gap > CELL_GAP * size || nextColumn) {
                    cells.push({ text, x: start });
                    text = item.text;
                    start = item.x;
                } else {
                    text += (gap > SPACE_GAP * size ? ' ' : '') + item.text;
                }
            }
            previous = item;
        }
        cells.push({ text, x: start });
        const kept = cells.map((cell) => ({ text: squeeze(cell.text), x: cell.x })).filter((cell) => cell.text !== '');
        if (kept.length > 0) found.push({ y: line[0].y, cells: kept });
    }

    return found;
}

/** Rows of cells for one page, top to bottom: the text of `layoutFromItems`. */
export function rowsFromItems(items: PdfItem[]): string[][] {
    return layoutFromItems(items).map((line) => line.cells.map((cell) => cell.text));
}
