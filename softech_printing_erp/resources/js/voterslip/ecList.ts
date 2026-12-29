/**
 * M09 voter slip: reads the Election Commission's PDF voter list. That list is not a table. Each page has a heading
 * (district, upazila, union, ward, voter area) and then blocks of six lines, three blocks side by side:
 *
 *     <serial>. নাম: <name>
 *     ভোটার নং: <number>
 *     পিতা: …   মাতা: …   পেশা: …, জন্ম তারিখ: …   ঠিকানা: …
 *
 * The serial, the name, the voter number and the voter area are taken. Father, mother, address and date of birth are
 * read into the result only when asked for; occupation never is. What the cover and the page headings say (district,
 * union, ward, voter area and so on) is returned beside the rows. The polling centre is not in this list at all, so it
 * is not guessed: the person chooses it.
 *
 * Pure: the text of each cell is passed through `decode` first (ecFont.ts does that for the Commission's font), and
 * this file has no value import from another file, so it is tested in Node with invented text only.
 */
import type { Line } from './pdfRows';

/** What the cover and the page headings of a list say. Anything not found is empty. */
export type EcDetails = {
    gender: string; district: string; upazila: string; union: string; ward: string; area: string; area_no: string;
    post_office: string; post_code: string;
    /** The day the list was published, as year-month-day. */
    published: string;
};

export type EcRead = {
    /** serial, name, voter number, area, and father, mother, address, birth date when asked for: one row per block that could be read. */
    rows: string[][];
    details: EcDetails;
    /** How many voters the cover says there are, or null when it does not say. */
    total: number | null;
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
const DAY = '([0-9\u09e6-\u09ef]{1,2}\\s*\\/\\s*[0-9\u09e6-\u09ef]{1,2}\\s*\\/\\s*[0-9\u09e6-\u09ef]{4})';
const BIRTH = new RegExp('জন্ম\\s*তারিখ\\s*:\\s*' + DAY);
const PUBLISHED = new RegExp('প্রকাশের\\s*তারিখ\\s*:\\s*' + DAY);
const GENDER = /ভোটার\s*তালিকা.*\((পুরুষ|মহিলা|হিজড়া)\)/s;
const DISTRICT = /^জেলা\s*:\s*(.+)$/s;
const UPAZILA = /^উপজেলা\s*(?:\/\s*থানা)?\s*:\s*(.+)$/s;
const AREA_NO = /^ভোটার\s*এলাকার\s*নম্বর\s*:\s*(\S+)/;
const POST_OFFICE = /^ডাকঘর\s*:\s*(.+)$/s;
const POST_CODE = /^পো[সষ]্টকোড\s*:\s*(\S+)/;
/** The cover gives the count of the whole area and then of this list's kind; the second is the one to compare with. */
const KIND_TOTAL = /মোট\s*(?:পুরুষ|মহিলা|হিজড়া)\s*ভোটার\s*সংখ্যা\s*:?\s*([0-9\u09e6-\u09ef]*)/;
const ALL_TOTAL = /সর্বমোট\s*ভোটার\s*সংখ্যা\s*:?\s*([0-9\u09e6-\u09ef]*)/;
/** Cells whose left edges differ by less than this are in one column. */
const COLUMN_GAP = 12;
/** Text this close to the left of a column, holding a label in its middle, is two pieces drawn as one. */
const OVERRUN = 80;
const LABELS = '(?:পিতা\\s*:|মাতা\\s*:|পেশা\\s*:|ঠিকানা\\s*:|ভোটার\\s*নং\\s*:)';
const STARTS_WITH_LABEL = new RegExp('^' + LABELS);
/** A label that begins a line of a block, found somewhere after the start of a cell. */
const INNER_LABEL = new RegExp('(?<=\\S.*)' + LABELS, 's');

type Placed = { y: number; x: number; text: string };

function anchorsOf(positions: number[]): number[] {
    const anchors: number[] = [];
    for (const x of [...positions].sort((a, b) => a - b)) {
        if (anchors.length === 0 || x - anchors[anchors.length - 1] > COLUMN_GAP) anchors.push(x);
    }

    return anchors;
}

const latin = (text: string) => text.replace(/[\u09e6-\u09ef]/g, (digit) => String(digit.charCodeAt(0) - 0x09e6));

/** A day written day/month/year, as year-month-day, or empty when there is none. */
function isoDay(text: string): string {
    const [day, month, year] = latin(text).split('/').map((part) => part.trim());

    return year === undefined ? '' : year + '-' + month.padStart(2, '0') + '-' + day.padStart(2, '0');
}

/** The number beside a count's label on the cover: in the same cell, or in the next cell of the same line. */
function coverTotal(cells: Placed[], label: RegExp): number | null {
    for (let at = 0; at < cells.length; at++) {
        const found = label.exec(cells[at].text);
        if (!found) continue;
        const next = cells[at + 1];
        const text = found[1] !== '' ? found[1] : next && Math.abs(next.y - cells[at].y) < 3 ? next.text.trim() : '';
        if (/^[0-9\u09e6-\u09ef]{1,6}$/.test(text)) return Number(latin(text));
    }

    return null;
}

/**
 * A watermark or a long line can be drawn so close to the next voter's line that the PDF gives them as one piece of
 * text. Such a cell is cut before the label, and the labelled part goes to the column it was meant for. What is left
 * in front is kept only when it starts where its column starts: text that begins part of the way across a column is
 * a watermark, not a line of the voter there.
 */
function uncrossed(cell: Placed, anchors: number[]): Placed[] {
    const column = anchors.find((anchor) => anchor > cell.x + COLUMN_GAP);
    const found = column === undefined ? null : INNER_LABEL.exec(cell.text);
    if (column === undefined || found === null) return [cell];
    // A label in the middle is ordinary text unless the cell is a whole line already or all but touches the column.
    if (!STARTS_WITH_LABEL.test(cell.text) && column - cell.x > OVERRUN) return [cell];
    const tail = { y: cell.y, x: column, text: cell.text.slice(found.index) };
    const own = anchors.some((anchor) => Math.abs(anchor - cell.x) <= COLUMN_GAP);
    const head = { ...cell, text: cell.text.slice(0, found.index).trim() };

    return [...(own ? [head] : []), ...uncrossed(tail, anchors)];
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
    const details: EcDetails = {
        gender: '', district: '', upazila: '', union: '', ward: '', area: '', area_no: '', post_office: '', post_code: '', published: '',
    };
    const headings: [keyof EcDetails, RegExp][] = [
        ['gender', GENDER], ['district', DISTRICT], ['upazila', UPAZILA], ['area_no', AREA_NO],
        ['post_office', POST_OFFICE], ['post_code', POST_CODE], ['published', PUBLISHED],
    ];
    let kindTotal: number | null = null;
    let allTotal: number | null = null;

    for (const page of pages) {
        const cells: Placed[] = page.flatMap((line) => line.cells.map((cell) => ({ y: line.y, x: cell.x, text: decode(cell.text) })));
        const starts = cells.filter((cell) => SERIAL.test(cell.text));
        serials += starts.length;
        numbers += cells.filter((cell) => NUMBER.test(cell.text)).length;

        voterArea = firstMatch(cells, VOTER_AREA) || voterArea;
        union = firstMatch(cells, UNION) || union;
        ward = firstMatch(cells, WARD) || ward;
        for (const [key, pattern] of headings) details[key] ||= firstMatch(cells, pattern);
        kindTotal ??= coverTotal(cells, KIND_TOTAL);
        allTotal ??= coverTotal(cells, ALL_TOTAL);
        area = [voterArea, ward === '' ? '' : WARD_WORD + ' ' + ward, union].filter((part) => part !== '').join(', ');
        if (starts.length === 0) continue;

        const found: { y: number; column: number; row: string[] }[] = [];
        const anchors = anchorsOf(starts.map((cell) => cell.x));
        const columns: Placed[][] = anchors.map(() => []);
        for (const cell of cells.flatMap((entry) => uncrossed(entry, anchors))) {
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
                        const born = BIRTH.exec(block.map((cell) => cell.text).join(' '))?.[1].replace(/\s+/g, '') ?? '';
                        row.push(labelled(block, FATHER, spacing), labelled(block, MOTHER, spacing), labelled(block, ADDRESS, spacing), born);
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

    Object.assign(details, { union, ward, area: voterArea, published: isoDay(details.published) });

    return serials >= 3 && numbers >= 3 ? { rows, details, total: kindTotal ?? allTotal, blocks, unread } : null;
}
