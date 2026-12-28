/**
 * PDF to Word and Excel: turns the placed lines of one PDF page into table rows and paragraphs. The lines come from
 * `layoutFromItems` (voterslip/pdfRows), and the text pieces give each cell its width and height. This file only works
 * on positions and text, so it is tested without a PDF. It keeps no value import from another file.
 */
import type { PdfItem, Line } from '../voterslip/pdfRows';

export type TextCell = { text: string; x: number; right: number };
export type TextLine = { y: number; height: number; cells: TextCell[] };
/** One paragraph of the Word file. More than one cell means a line that had wide gaps: the cells are set apart by tabs. */
export type Paragraph = { cells: { text: string; offset: number }[]; size: number };

/** Adds to each line how tall it is and how far right each of its cells reaches. */
export function textLines(items: PdfItem[], lines: Line[]): TextLine[] {
    const members: PdfItem[][] = lines.map(() => []);
    for (const item of items) {
        if (item.text.trim() === '' || lines.length === 0) continue;
        let nearest = 0;
        for (let index = 1; index < lines.length; index++) {
            if (Math.abs(item.y - lines[index].y) < Math.abs(item.y - lines[nearest].y)) nearest = index;
        }
        members[nearest].push(item);
    }

    return lines.map((line, at) => ({
        y: line.y,
        height: members[at].reduce((tallest, item) => Math.max(tallest, item.height), 0) || 10,
        cells: line.cells.map((cell, index) => {
            const next = line.cells[index + 1]?.x ?? Infinity;
            const right = members[at]
                .filter((item) => item.x >= cell.x - 0.01 && item.x < next - 0.01)
                .reduce((furthest, item) => Math.max(furthest, item.x + item.width), cell.x);

            return { text: cell.text, x: cell.x, right: Math.max(right, cell.x + 1) };
        }),
    }));
}

type Column = { left: number; right: number };

const overlaps = (column: Column, cell: TextCell) => column.left < cell.right && cell.x < column.right;

/**
 * The columns of a page, from the lines that have more than one cell. Narrow cells are placed first, so a heading that
 * spans several columns does not glue them into one.
 */
function columnsOf(lines: TextLine[]): Column[] {
    const columns: Column[] = [];
    const cells = lines.filter((line) => line.cells.length > 1).flatMap((line) => line.cells);
    for (const cell of [...cells].sort((a, b) => (a.right - a.x) - (b.right - b.x))) {
        const found = columns.filter((column) => overlaps(column, cell));
        if (found.length === 0) columns.push({ left: cell.x, right: cell.right });
        else if (found.length === 1) {
            found[0].left = Math.min(found[0].left, cell.x);
            found[0].right = Math.max(found[0].right, cell.right);
        }
    }

    return columns.sort((a, b) => a.left - b.left);
}

/** Rows for a sheet: every cell is put under the column it lies in, and a column with nothing on a line stays empty. */
export function tableRows(lines: TextLine[]): string[][] {
    const columns = columnsOf(lines);

    return lines.map((line) => {
        const row: string[] = Array.from({ length: Math.max(1, columns.length) }, () => '');
        for (const cell of line.cells) {
            let at = columns.findIndex((column) => overlaps(column, cell));
            if (at < 0) {
                const distance = (column: Column) => Math.abs((column.left + column.right) - (cell.x + cell.right));
                at = columns.reduce((best, column, index) => (distance(column) < distance(columns[best]) ? index : best), 0);
            }
            row[at] = row[at] === '' ? cell.text : row[at] + ' ' + cell.text;
        }

        return row;
    });
}

/** A line that opens a list item starts its own paragraph. */
const LIST_START = /^([•●▪◦‣*-]|\(?[0-9০-৯A-Za-zক-হ]{1,3}[.)।])\s/;

/**
 * Joins the lines of running text into paragraphs: a line continues the one before when that one reached the right
 * edge of the text, and the two are close, alike in size and not indented.
 */
export function paragraphs(lines: TextLine[]): Paragraph[] {
    const cells = lines.flatMap((line) => line.cells);
    const left = cells.reduce((least, cell) => Math.min(least, cell.x), Infinity);
    const right = cells.reduce((most, cell) => Math.max(most, cell.right), -Infinity);
    const found: Paragraph[] = [];
    let previous: TextLine | null = null;

    for (const line of lines) {
        const [first] = line.cells;
        const continues = previous !== null
            && previous.cells.length === 1 && line.cells.length === 1
            && previous.cells[0].right >= left + 0.85 * (right - left)
            && previous.y - line.y <= 1.8 * Math.max(line.height, previous.height)
            && Math.abs(line.height - previous.height) <= 0.15 * previous.height
            && first.x <= previous.cells[0].x + 0.5 * line.height
            && !LIST_START.test(first.text);
        if (continues) found[found.length - 1].cells[0].text += ' ' + first.text;
        else found.push({ cells: line.cells.map((cell) => ({ text: cell.text, offset: cell.x - left })), size: line.height });
        previous = line;
    }

    return found;
}
