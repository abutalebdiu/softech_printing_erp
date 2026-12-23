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

const squeeze = (text: string) => text.replace(/\s+/g, ' ').trim();

/** One cell of a line: its text and where it starts on the page. */
export type Cell = { text: string; x: number };
/** One line of a page: the height it sits at (larger is higher up) and its cells, left to right. */
export type Line = { y: number; cells: Cell[] };

/**
 * The lines of one page, top to bottom, each split into cells where the gap between two pieces is wide. Pieces are put
 * in order by position, because many PDFs write a whole column before the next.
 */
export function layoutFromItems(items: PdfItem[]): Line[] {
    const pieces = items.filter((item) => item.text.trim() !== '' && Number.isFinite(item.x) && Number.isFinite(item.y));
    if (pieces.length === 0) return [];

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
                if (gap > CELL_GAP * size) {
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
