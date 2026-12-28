/**
 * M09 voter slip: reads the Election Commission's PDF voter list. That list is not a table. Each page has a heading
 * (district, upazila, union, ward, voter area) and then blocks of six lines, three blocks side by side:
 *
 *     <serial>. নাম: <name>
 *     ভোটার নং: <number>
 *     পিতা: …   মাতা: …   পেশা: …, জন্ম তারিখ: …   ঠিকানা: …
 *
 * The serial, the name, the voter number and the voter area are taken. Father, mother and address are read into the
 * result only when asked for (a candidate's slip shows them); occupation and date of birth never are. The polling
 * centre is not in this list at all, so it is not guessed: the person types it once.
 *
 * Pure: the text of each cell is passed through `decode` first (ecFont.ts does that for the Commission's font), and
 * this file has no value import from another file, so it is tested in Node with invented text only.
 */
import type { Line } from './pdfRows';

export type EcRead = {
    /** serial, name, voter number, area, and father, mother, address when asked for: one row per block that could be read. */
    rows: string[][];
    /** Blocks found, and how many of them lacked a voter number and were left out. */
    blocks: number;
    unread: number;
};

/** য় is one character or two (য and a dot) depending on how text was normalised; a label must match both. */
const YO = '(?:\\u09df|\\u09af\\u09bc)';
const SERIAL = /^([0-9\u09e6-\u09ef]{1,6})\s*\.\s*নাম\s*:\s*(.*)$/s;
const NUMBER = /^ভোটার\s*নং\s*:\s*(.*)$/s;
const VOTER_AREA = /^ভোটার\s*এলাকার\s*নাম\s*:\s*(.+)$/s;
const UNION = new RegExp('^ইউনি' + YO + 'ন[^:]*:\\s*(.+)$', 's');
const WARD = new RegExp('^ও' + YO + 'ার্ড\\s*নম্বর[^:]*:\\s*(\\S+)');
/** The word for ward as normalised text spells it. */
const WARD_WORD = 'ও\u09af\u09bcার্ড';
const FATHER = /^পিতা\s*:\s*(.*)$/s;
const MOTHER = /^মাতা\s*:\s*(.*)$/s;
const JOB = /^পেশা\s*:/;
const ADDRESS = /^ঠিকানা\s*:\s*(.*)$/s;
/** Cells whose left edges differ by less than this are in one column. */
const COLUMN_GAP = 12;

type Placed = { y: number; x: number; text: string };

function anchorsOf(positions: number[]): number[] {
    const anchors: number[] = [];
    for (const x of [...positions].sort((a, b) => a - b)) {
        if (anchors.length === 0 || x - anchors[anchors.length - 1] > COLUMN_GAP) anchors.push(x);
    }

    return anchors;
}

function firstMatch(cells: Placed[], pattern: RegExp): string {
    for (const cell of cells) {
        const found = pattern.exec(cell.text)?.[1].trim();
        if (found) return found;
    }

    return '';
}

/**
 * The text after a label, with the lines that follow it up to the next label. A line that sits much further down than
 * the lines of this block do (a page number or a footer under the last block) is not part of it.
 */
function labelled(cells: Placed[], label: RegExp, spacing: number): string {
    const at = cells.findIndex((cell) => label.test(cell.text));
    if (at < 0) return '';
    const parts = [label.exec(cells[at].text)?.[1] ?? ''];
    for (let next = at + 1; next < cells.length; next++) {
        const cell = cells[next];
        if ([FATHER, MOTHER, JOB, ADDRESS, NUMBER].some((other) => other.test(cell.text))) break;
        if (cells[next - 1].y - cell.y > spacing * 1.6) break;
        parts.push(cell.text);
    }

    return parts.join(' ').replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '');
}

/** How far apart the lines of one block are: the smallest real gap between two of them. */
function lineSpacing(cells: Placed[]): number {
    const gaps = cells.slice(1).map((cell, index) => cells[index].y - cell.y).filter((gap) => gap > 2);

    return gaps.length === 0 ? 0 : Math.min(...gaps);
}

function readBlock(lines: string[]): { serial: string; name: string; voterNo: string } | null {
    const first = SERIAL.exec(lines[0]);
    if (!first) return null;
    const at = lines.findIndex((line, index) => index > 0 && NUMBER.test(line));
    if (at < 0) return null;
    const voterNo = NUMBER.exec(lines[at])?.[1] ?? '';

    return { serial: first[1], name: [first[2], ...lines.slice(1, at)].join(' ').trim(), voterNo: voterNo.trim() };
}

/**
 * Reads the pages of a Commission list. Returns null when the pages do not look like one (fewer than three serial and
 * voter-number lines), so the caller can try the ordinary table reading instead.
 */
export function readEcList(pages: Line[][], decode: (text: string) => string, extras = false): EcRead | null {
    const rows: string[][] = [];
    let blocks = 0;
    let unread = 0;
    let serials = 0;
    let numbers = 0;
    let area = '';
    // Later pages often have a shorter heading: each part is kept from the last page that had it.
    let voterArea = '';
    let union = '';
    let ward = '';

    for (const page of pages) {
        const cells: Placed[] = page.flatMap((line) => line.cells.map((cell) => ({ y: line.y, x: cell.x, text: decode(cell.text) })));
        const starts = cells.filter((cell) => SERIAL.test(cell.text));
        serials += starts.length;
        numbers += cells.filter((cell) => NUMBER.test(cell.text)).length;

        voterArea = firstMatch(cells, VOTER_AREA) || voterArea;
        union = firstMatch(cells, UNION) || union;
        ward = firstMatch(cells, WARD) || ward;
        area = [voterArea, ward === '' ? '' : WARD_WORD + ' ' + ward, union].filter((part) => part !== '').join(', ');
        if (starts.length === 0) continue;

        const found: { y: number; column: number; row: string[] }[] = [];
        const anchors = anchorsOf(starts.map((cell) => cell.x));
        const columns: Placed[][] = anchors.map(() => []);
        for (const cell of cells) {
            let column = -1;
            anchors.forEach((anchor, index) => {
                if (anchor <= cell.x + COLUMN_GAP) column = index;
            });
            if (column >= 0) columns[column].push(cell);
        }

        columns.forEach((column, columnIndex) => {
            let block: Placed[] | null = null;
            const close = () => {
                if (block === null) return;
                blocks++;
                const read = readBlock(block.map((cell) => cell.text));
                if (read) {
                    const row = [read.serial, read.name, read.voterNo, area];
                    if (extras) {
                        const spacing = lineSpacing(block);
                        row.push(labelled(block, FATHER, spacing), labelled(block, MOTHER, spacing), labelled(block, ADDRESS, spacing));
                    }
                    found.push({ y: block[0].y, column: columnIndex, row });
                } else {
                    unread++;
                }
                block = null;
            };
            for (const cell of column.sort((a, b) => b.y - a.y || a.x - b.x)) {
                if (SERIAL.test(cell.text)) {
                    close();
                    block = [cell];
                } else if (block !== null) {
                    block.push(cell);
                }
            }
            close();
        });
        // Reading order: block rows from the top, and left to right inside a row.
        found.sort((a, b) => (Math.abs(a.y - b.y) < 3 ? a.column - b.column : b.y - a.y));
        for (const entry of found) rows.push(entry.row);
    }

    return serials >= 3 && numbers >= 3 ? { rows, blocks, unread } : null;
}
