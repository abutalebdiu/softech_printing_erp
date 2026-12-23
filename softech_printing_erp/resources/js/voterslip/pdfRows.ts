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

/**
 * Rows of cells for one page, top to bottom. A row is the pieces on one line, split into cells where the gap between
 * two pieces is wide. Pieces are put in order by position, because many PDFs write a whole column before the next.
 */
export function rowsFromItems(items: PdfItem[]): string[][] {
    const pieces = items.filter((item) => item.text.trim() !== '' && Number.isFinite(item.x) && Number.isFinite(item.y));
    if (pieces.length === 0) return [];

    const heightOf = (item: PdfItem) => (item.height > 0 ? item.height : 10);
    const lines: PdfItem[][] = [];
    for (const item of [...pieces].sort((a, b) => b.y - a.y || a.x - b.x)) {
        const line = lines[lines.length - 1];
        if (line && Math.abs(item.y - line[0].y) <= SAME_LINE * Math.max(heightOf(item), heightOf(line[0]))) line.push(item);
        else lines.push([item]);
    }

    const rows: string[][] = [];
    for (const line of lines) {
        const cells: string[] = [];
        let cell = '';
        let previous: PdfItem | null = null;
        for (const item of [...line].sort((a, b) => a.x - b.x)) {
            if (previous === null) {
                cell = item.text;
            } else {
                const gap = item.x - (previous.x + previous.width);
                const size = Math.max(heightOf(previous), heightOf(item));
                if (gap > CELL_GAP * size) {
                    cells.push(cell);
                    cell = item.text;
                } else {
                    cell += (gap > SPACE_GAP * size ? ' ' : '') + item.text;
                }
            }
            previous = item;
        }
        cells.push(cell);
        const kept = cells.map(squeeze).filter((value) => value !== '');
        if (kept.length > 0) rows.push(kept);
    }

    return rows;
}
