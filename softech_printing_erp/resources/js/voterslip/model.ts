/**
 * M09 voter slip: a voter, the checks on a list that is being read, and what one slip says and where it goes on the
 * paper. This file is pure and tested in Node. A list is read in the browser; the rows that pass are then saved on
 * the server (VoterRecords in PHP checks every one again).
 */
export type Voter = {
    serial: string; name: string; voterNo: string; centre: string; area: string; father?: string; mother?: string; address?: string;
    /** Year-month-day. */
    birthDate?: string;
};
export type Field = keyof Voter;
/** Text a voter is kept without when it is missing or unfit. */
export const EXTRA_FIELDS = ['father', 'mother', 'address'] as const;
/** What a list file can give. The polling centre is chosen for the whole list, so it is not among them. */
export const IMPORT_FIELDS: Field[] = ['serial', 'name', 'voterNo', 'birthDate', ...EXTRA_FIELDS, 'area'];
/** Fields a row cannot be kept without. */
export const REQUIRED: Field[] = ['name', 'voterNo'];

/** The server holds the same limits (VoterRecords and VoterSlips in PHP). */
export const LIMITS = {
    serial: 6, name: 120, area: 120, father: 120, mother: 120, address: 200,
    voterNo: { min: 4, max: 20 },
    printerName: 60, printerAddress: 100, printerPhone: 20,
    /** The most voters one list holds, the most slips in one PDF, and the most files read in one go. */
    rows: 10_000, batch: 500, files: 200,
    /** Bad rows named in a message. */
    shown: 50,
    passphrase: 10, file: 25 * 1024 * 1024,
};

/**
 * How many digits a national ID number has: 10 on a smart card, 13 or 17 on older ones. A slip never needs one, so a
 * number of these lengths is not taken as a voter number. This relies on a voter number on the Commission's list
 * having 12 digits, as on the one real list read so far (see the README).
 */
export const NID_LENGTHS = [10, 13, 17];

const BENGALI_ZERO = 0x09e6;

export function toLatinDigits(text: string): string {
    return text.replace(/[\u09e6-\u09ef]/g, (digit) => String(digit.charCodeAt(0) - BENGALI_ZERO));
}

export function toBanglaDigits(text: string): string {
    return text.replace(/[0-9]/g, (digit) => String.fromCharCode(BENGALI_ZERO + Number(digit)));
}

/** True when a text holds ten or more digits in a row (spaces and hyphens between them count), as an ID or phone number does. */
export function hasLongNumber(text: string): boolean {
    return /[0-9](?:[ -]?[0-9]){9}/.test(toLatinDigits(text));
}

/** True for an Excel file (xlsx and xls), which is not read: its bytes would come out as nonsense rows. */
export function isSpreadsheet(bytes: Uint8Array): boolean {
    return [[0x50, 0x4b, 0x03, 0x04], [0xd0, 0xcf, 0x11, 0xe0]].some((start) => start.every((byte, at) => bytes[at] === byte));
}

/** The text of a list file. Excel saves "Unicode text" as UTF-16, which starts with a mark that says so; all else is UTF-8. */
export function decodeText(bytes: Uint8Array): string {
    const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';

    return new TextDecoder(encoding).decode(bytes);
}

/** Composed form, no control characters or hidden marks, one space between words. Joiners stay: Bangla needs them. */
export function cleanText(text: string): string {
    return text.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028\u2029\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
}

const brokenMarks = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ufffd\ue000-\uf8ff]/;
const isSign = (code: number) => (code >= 0x09be && code <= 0x09cc) || code === 0x09d7;
const isConsonant = (code: number) => (code >= 0x0995 && code <= 0x09b9) || code === 0x09ce || code === 0x09dc || code === 0x09dd || code === 0x09df;

/**
 * True when text carries the marks of a failed reading: control or missing-character marks, or a Bangla vowel sign in
 * a place it cannot be (at the start of a word, or after another vowel sign). A PDF that stores letters in the order
 * they are drawn gives the second kind. Good Bangla never does. It does not catch a sign that merely sits one
 * consonant too early, which is why a reading from a PDF is also shown to a person before it is kept.
 */
export function brokenText(text: string): boolean {
    // Two question marks together are what Bangla turns into when a file is saved in an encoding without it.
    if (brokenMarks.test(text) || text.includes('??')) return true;
    const codes = Array.from(text, (char) => char.codePointAt(0) ?? 0);
    for (let at = 0; at < codes.length; at++) {
        if (!isSign(codes[at])) continue;
        const before = at > 0 ? codes[at - 1] : 0;
        const fits = isConsonant(before) || (before >= 0x0985 && before <= 0x0994) || before === 0x09bc || (before === 0x09c7 && (codes[at] === 0x09be || codes[at] === 0x09d7));
        if (!fits) return true;
    }

    return false;
}

/** Characters that old Bangla fonts turn into when a PDF has no proper text mapping: accented Latin, curly marks, private-use or missing marks. */
function isOdd(code: number): boolean {
    return (code >= 0x80 && code <= 0xff) || (code >= 0x2018 && code <= 0x203a) || (code >= 0xe000 && code <= 0xf8ff)
        || code === 0xfffd || [0x152, 0x153, 0x160, 0x161, 0x178, 0x17d, 0x17e, 0x192, 0x2c6, 0x2dc, 0x2122].includes(code);
}

/**
 * True when the text read from a PDF looks like font leftovers and not names: many odd characters, or more than one
 * cell in twenty with the marks of a failed reading. A few such cells are left out one by one as rows (brokenText).
 * It cannot catch an old font that maps to plain letters. That is why the first rows are always shown to a person.
 */
export function looksGarbled(lines: string[][]): boolean {
    let letters = 0;
    let odd = 0;
    let cells = 0;
    let broken = 0;
    for (const row of lines) {
        for (const cell of row) {
            if (/^[\s0-9\u09e6-\u09ef.,:;()\-/]*$/.test(cell)) continue;
            cells++;
            if (brokenText(cell)) broken++;
            for (const char of cell) {
                if (/[\s0-9\u09e6-\u09ef.,:;()\-/]/.test(char)) continue;
                letters++;
                if (isOdd(char.codePointAt(0) ?? 0)) odd++;
            }
        }
    }

    return (letters >= 20 && odd / letters > 0.1) || (cells >= 5 && broken / cells > 0.05);
}

export function parseDelimited(text: string): string[][] {
    const source = text.replace(/^\ufeff/, '');
    const firstLine = source.split(/\r\n|\n|\r/, 1)[0] ?? '';
    const delimiter = [',', '\t', ';', '|'].map((mark) => ({ mark, count: firstLine.split(mark).length - 1 })).sort((a, b) => b.count - a.count)[0];
    const separator = delimiter.count > 0 ? delimiter.mark : ',';
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = '';
    let quoted = false;

    const endCell = () => {
        row.push(cell);
        cell = '';
    };
    const endRow = () => {
        endCell();
        if (row.some((value) => value.trim() !== '')) rows.push(row);
        row = [];
    };

    for (let at = 0; at < source.length; at++) {
        const char = source[at];
        if (quoted) {
            if (char === '"' && source[at + 1] === '"') {
                cell += '"';
                at++;
            } else if (char === '"') {
                quoted = false;
            } else {
                cell += char;
            }
        } else if (char === '"' && cell === '') {
            quoted = true;
        } else if (char === separator) {
            endCell();
        } else if (char === '\n' || char === '\r') {
            if (char === '\r' && source[at + 1] === '\n') at++;
            endRow();
        } else {
            cell += char;
        }
    }
    if (cell !== '' || row.length > 0) endRow();

    return rows;
}

const aliases: Record<Field, string[]> = {
    serial: ['serial', 'serialno', 'serialnumber', 'sl', 'slno', 'srl', 'ক্রমিক', 'ক্রমিকনং', 'ক্রমিকনম্বর', 'ক্রমিকনাম্বার', 'ক্রম'],
    name: ['name', 'votername', 'fullname', 'নাম', 'ভোটারেরনাম'],
    voterNo: ['voterno', 'voternumber', 'voterid', 'votersno', 'ভোটারনং', 'ভোটারনম্বর', 'ভোটারনাম্বার', 'ভোটারআইডি'],
    centre: ['centre', 'center', 'pollingcentre', 'pollingcenter', 'votecentre', 'votecenter', 'ভোটকেন্দ্র', 'কেন্দ্র', 'কেন্দ্রেরনাম'],
    area: ['area', 'voterarea', 'ward', 'union', 'এলাকা', 'ভোটারএলাকা', 'ওয়ার্ড', 'ইউনিয়ন'],
    birthDate: ['birthdate', 'dateofbirth', 'dob', 'জন্মতারিখ', 'জন্মেরতারিখ'],
    father: ['father', 'fathername', 'fathersname', 'পিতা', 'পিতারনাম', 'বাবা', 'বাবারনাম'],
    mother: ['mother', 'mothername', 'mothersname', 'মাতা', 'মাতারনাম', 'মা', 'মায়েরনাম'],
    address: ['address', 'ঠিকানা'],
};

function headerKey(text: string): string {
    return cleanText(text).toLowerCase().replace(/[\s_\-.:()/]+/g, '');
}

export type Mapping = Partial<Record<Field, number>>;

/** Which column holds which field, judged only from the heading words. A person confirms or changes every choice. */
export function guessColumns(header: string[]): Mapping {
    const mapping: Mapping = {};
    const used = new Set<number>();
    for (const field of IMPORT_FIELDS) {
        const column = header.findIndex((text, index) => !used.has(index) && aliases[field].includes(headerKey(text)));
        if (column >= 0) {
            mapping[field] = column;
            used.add(column);
        }
    }

    return mapping;
}

export type Table = { header: string[] | null; rows: string[][]; mapping: Mapping; columns: number };

/** Reads a file's text. A first line that names the name and voter number columns is a heading; otherwise there is none. */
export function readTable(text: string): Table {
    const all = parseDelimited(text);
    const guess = all.length > 0 ? guessColumns(all[0]) : {};
    const hasHeader = guess.name !== undefined && guess.voterNo !== undefined;

    return {
        header: hasHeader ? all[0] : null,
        rows: hasHeader ? all.slice(1) : all,
        mapping: hasHeader ? guess : {},
        columns: all.reduce((most, row) => Math.max(most, row.length), 0),
    };
}

/**
 * Lines of a PDF that were not read as rows: how many, and a few different ones so a person can see what they were.
 * `rowLike` counts those with two or more cells. They look like voters but their cell count differs from the rest
 * (an empty cell is the usual cause), so those voters are not in the list.
 */
export type Ignored = { count: number; samples: string[]; rowLike: number };

const pageNumber = /^[0-9\u09e6-\u09ef]{1,4}$/;

/**
 * Rows of a table read from a PDF, each line already split into cells (pdfRows.ts). A line that names the name and voter
 * number columns is a heading, and the same heading repeated on later pages is dropped. Rows are the lines with the
 * usual number of cells. Every other line is left out and reported, because a centre name or a wrapped name can hide there.
 */
export function readPdfRows(lines: string[][]): { table: Table; ignored: Ignored } {
    const isHeading = lines.map((line) => {
        const guess = guessColumns(line);

        return guess.name !== undefined && guess.voterNo !== undefined;
    });
    const firstHeading = isHeading.indexOf(true);
    const candidates = lines.filter((line, index) => index >= Math.max(firstHeading, 0) && !isHeading[index] && line.length >= 2);

    const tally = new Map<number, number>();
    for (const line of candidates) tally.set(line.length, (tally.get(line.length) ?? 0) + 1);
    let columns = 0;
    let most = 0;
    for (const [width, count] of tally) {
        if (count > most || (count === most && width > columns)) {
            columns = width;
            most = count;
        }
    }

    const rows = candidates.filter((line) => line.length === columns);
    const used = new Set(rows);
    const left = lines.filter((line, index) => !isHeading[index] && !used.has(line));
    const header = firstHeading >= 0 && lines[firstHeading].length === columns ? lines[firstHeading] : null;

    const seen = new Set<string>();
    const samples: string[] = [];
    for (const line of left) {
        const text = line.join(' | ');
        const key = text.replace(/[0-9\u09e6-\u09ef]+/g, '#');
        if ((line.length === 1 && pageNumber.test(line[0])) || seen.has(key)) continue;
        seen.add(key);
        if (samples.length < 5) samples.push(text.length > 120 ? text.slice(0, 120) + '…' : text);
    }

    return {
        table: { header, rows, mapping: header ? guessColumns(header) : {}, columns },
        ignored: { count: left.length, samples, rowLike: left.filter((line) => line.length >= 2).length },
    };
}

export type IssueCode = 'missingName' | 'missingNumber' | 'badNumber' | 'nidNumber' | 'badSerial' | 'brokenText' | 'longNumber' | 'tooLong' | 'duplicateNumber';
export type Issue = { line: number; code: IssueCode };
export type Checked = {
    voters: Voter[];
    rowsRead: number;
    issues: Issue[];
    counts: Record<IssueCode, number>;
    tooMany: boolean;
    /** Voters kept with a father, mother, address or birth date left empty because what was there could not be used. */
    blanked: number;
};

const emptyCounts = (): Record<IssueCode, number> => ({
    missingName: 0, missingNumber: 0, badNumber: 0, nidNumber: 0, badSerial: 0, brokenText: 0, longNumber: 0, tooLong: 0, duplicateNumber: 0,
});

/**
 * A date of birth written day/month/year (as the Commission writes it, in either digits) or year-month-day, as
 * year-month-day. Empty when it is neither, when there is no such day, or when nobody living was born on it.
 */
export function parseBirthDate(text: string): string {
    const plain = toLatinDigits(cleanText(text)).replace(/\s/g, '');
    const last = /^([0-9]{1,2})[/.-]([0-9]{1,2})[/.-]([0-9]{4})$/.exec(plain);
    const first = /^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})$/.exec(plain);
    const parts = last ? [last[3], last[2], last[1]] : first ? [first[1], first[2], first[3]] : null;
    if (parts === null) return '';
    const day = parts[0] + '-' + parts[1].padStart(2, '0') + '-' + parts[2].padStart(2, '0');
    const time = Date.parse(day + 'T00:00:00Z');
    if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== day) return '';

    return day >= '1900-01-01' && time <= Date.now() ? day : '';
}

/**
 * Checks every row against the layout and keeps the good ones (FR-09-06). A voter number seen twice is kept once,
 * the first time (FR-09-07). Rows that fail are left out and counted: nothing is guessed or repaired. A father,
 * mother, address or birth date that cannot be used is left empty and counted, and the voter is still kept.
 * `firstLine` is the line number in the file of the first row given, so a message can point at the right line.
 */
export function checkRows(rows: string[][], mapping: Mapping, firstLine = 1): Checked {
    const result: Checked = { voters: [], rowsRead: rows.length, issues: [], counts: emptyCounts(), tooMany: rows.length > LIMITS.rows, blanked: 0 };
    if (result.tooMany) return result;

    const seen = new Set<string>();
    const fail = (line: number, code: IssueCode) => {
        result.counts[code]++;
        if (result.issues.length < LIMITS.shown) result.issues.push({ line, code });
    };
    const cell = (row: string[], field: Field) => {
        const column = mapping[field];

        return column === undefined ? '' : cleanText(row[column] ?? '');
    };

    rows.forEach((row, index) => {
        const line = firstLine + index;
        const name = cell(row, 'name');
        const voterNo = toLatinDigits(cell(row, 'voterNo')).replace(/\s/g, '');
        // Some lists write 0007 for serial 7.
        const serial = toLatinDigits(cell(row, 'serial')).replace(/\s/g, '').replace(/^0+(?=[0-9])/, '');
        const area = cell(row, 'area');

        if (name === '') return fail(line, 'missingName');
        if (voterNo === '') return fail(line, 'missingNumber');
        if (!new RegExp('^[0-9]{' + LIMITS.voterNo.min + ',' + LIMITS.voterNo.max + '}$').test(voterNo)) return fail(line, 'badNumber');
        if (NID_LENGTHS.includes(voterNo.length)) return fail(line, 'nidNumber');
        if (serial !== '' && !/^[1-9][0-9]*$/.test(serial)) return fail(line, 'badSerial');
        if ((['name', 'area'] as Field[]).some((field) => mapping[field] !== undefined && brokenText(row[mapping[field] as number] ?? ''))) return fail(line, 'brokenText');
        if ([serial, name, area].some(hasLongNumber)) return fail(line, 'longNumber');
        if (name.length > LIMITS.name || area.length > LIMITS.area || serial.length > LIMITS.serial) return fail(line, 'tooLong');
        if (seen.has(voterNo)) return fail(line, 'duplicateNumber');

        seen.add(voterNo);
        const voter: Voter = { serial, name, voterNo, centre: '', area };
        let blanked = false;
        for (const field of EXTRA_FIELDS) {
            const text = cell(row, field);
            if (text === '') continue;
            const column = mapping[field];
            if ((column !== undefined && brokenText(row[column] ?? '')) || hasLongNumber(text) || text.length > LIMITS[field]) blanked = true;
            else voter[field] = text;
        }
        const born = cell(row, 'birthDate');
        if (born !== '') {
            const day = parseBirthDate(born);
            if (day === '') blanked = true;
            else voter.birthDate = day;
        }
        if (blanked) result.blanked++;
        result.voters.push(voter);
    });

    return result;
}

/** Cuts a list into parts of at most `size` (one PDF holds at most 500 slips). */
export function partsOf(voters: Voter[], size: number = LIMITS.batch): Voter[][] {
    const parts: Voter[][] = [];
    for (let first = 0; first < voters.length; first += size) parts.push(voters.slice(first, first + size));

    return parts;
}

export type SortBy = 'serial' | 'address' | 'name';

/** The order slips come out in. `serial` is the order the server gives: list by list, by serial number. */
export function sortVoters(voters: Voter[], by: SortBy): Voter[] {
    if (by === 'serial') return voters;
    const collator = new Intl.Collator('bn', { numeric: true });
    const key = (voter: Voter) => (by === 'name' ? voter.name : voter.address ?? '');

    return [...voters].sort((a, b) => collator.compare(key(a), key(b)));
}

/** Invented people for tests and the sample file. None of these is a real person or a real voter number. */
export function sampleVoters(count: number): Voter[] {
    const centres = [
        { centre: 'নমুনা কেন্দ্র ক', area: 'নমুনা ওয়ার্ড ১' },
        { centre: 'নমুনা কেন্দ্র খ', area: 'নমুনা ওয়ার্ড ২' },
    ];

    return Array.from({ length: count }, (_, index) => {
        const place = centres[index % centres.length];

        return {
            serial: String(Math.floor(index / centres.length) + 1),
            name: 'নমুনা ভোটার ' + toBanglaDigits(String(index + 1).padStart(3, '0')),
            voterNo: '9999999' + String(index + 1).padStart(5, '0'),
            centre: place.centre,
            area: place.area,
        };
    });
}

export function sampleCsv(): string {
    const rows = sampleVoters(6).map((voter) => [voter.serial, voter.name, voter.voterNo, '01/01/1980', 'নমুনা পিতা', 'নমুনা মাতা', 'নমুনা গ্রাম', voter.area]);

    return [['serial', 'name', 'voter_no', 'birth_date', 'father', 'mother', 'address', 'area'], ...rows]
        .map((row) => row.map((value) => (value.includes(',') ? '"' + value + '"' : value)).join(',')).join('\r\n') + '\r\n';
}

export type SlipLang = 'bn' | 'en';

/** The words of a slip. A plain slip has no symbol, candidate, party, photograph or appeal for a vote (candidate.ts has the other kind). */
export const slipWords = {
    bn: {
        heading: 'ভোটার স্লিপ', serial: 'ক্রমিক নং', name: 'নাম', voterNo: 'ভোটার নম্বর', centre: 'ভোট কেন্দ্র', area: 'এলাকা', date: 'ভোটের তারিখ',
        note: 'এই স্লিপ শুধু তথ্যের জন্য। এটি ভোটের কার্ড নয়।', printer: 'মুদ্রণ', quantity: 'সংখ্যা', printedOn: 'মুদ্রণের তারিখ',
        father: 'পিতা', mother: 'মাতা', address: 'ঠিকানা', voterArea: 'ভোটার এলাকা', voterNoShort: 'ভোটার নং', birth: 'জন্ম তারিখ', mobile: 'মোবাইল',
        months: ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'],
    },
    en: {
        heading: 'Voter slip', serial: 'Serial no.', name: 'Name', voterNo: 'Voter number', centre: 'Polling centre', area: 'Area', date: 'Voting date',
        note: 'This slip is for information only. It is not a voter card.', printer: 'Printed by', quantity: 'Copies', printedOn: 'Printed on',
        father: 'Father', mother: 'Mother', address: 'Address', voterArea: 'Voter area', voterNoShort: 'Voter no.', birth: 'Born', mobile: 'Mobile',
        months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    },
} as const;

/** The printer's line that election printing carries: who printed, where, how many copies and on which day. */
export type Printer = { name: string; address: string; phone: string; quantity: number; date: string };

export type SlipContent = { heading: string; subheading: string; rows: { label: string; value: string }[]; note: string; printer: string[] };

/**
 * A date from a date field (yyyy-mm-dd) as people read it: ২১ জানুয়ারি ২০২৭, 21 January 2027. The month names are
 * written here so every browser prints the same words. Anything else is left as it is.
 */
export function showDate(date: string, lang: SlipLang): string {
    const parts = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(date);
    const month = parts ? slipWords[lang].months[Number(parts[2]) - 1] : undefined;
    if (!parts || month === undefined) return date;
    const text = Number(parts[3]) + ' ' + month + ' ' + parts[1];

    return lang === 'bn' ? toBanglaDigits(text) : text;
}

/**
 * The words printed on one slip, in order. A blank value leaves out its line, and without a printer's name there is
 * no printer's line. What of a voter is printed is decided before this, by {@link trimVoter}.
 */
export function slipContent(voter: Voter, lang: SlipLang, election: string, date: string, printer: Printer | null = null): SlipContent {
    const words = slipWords[lang];
    const digits = (text: string) => (lang === 'bn' ? toBanglaDigits(text) : text);
    const rows = [
        { label: words.serial, value: digits(voter.serial) },
        { label: words.name, value: voter.name },
        { label: words.voterNo, value: digits(voter.voterNo) },
        { label: words.father, value: voter.father ?? '' },
        { label: words.mother, value: voter.mother ?? '' },
        { label: words.birth, value: showDate(voter.birthDate ?? '', lang) },
        { label: words.address, value: voter.address ?? '' },
        { label: words.centre, value: voter.centre },
        { label: words.area, value: voter.area },
        { label: words.date, value: showDate(date, lang) },
    ].filter((row) => row.value !== '');
    return { heading: words.heading, subheading: election, rows, note: words.note, printer: printerLines(printer, lang) };
}

/** The printer's line of a slip as two lines: who and where, then how many and when. None without a printer's name. */
export function printerLines(printer: Printer | null, lang: SlipLang): string[] {
    const words = slipWords[lang];
    const name = cleanText(printer?.name ?? '');
    if (printer === null || name === '') return [];
    const quantity = lang === 'bn' ? toBanglaDigits(String(printer.quantity)) : String(printer.quantity);

    return [
        words.printer + ': ' + [name, cleanText(printer.address), cleanText(printer.phone) === '' ? '' : words.mobile + ' ' + (lang === 'bn' ? toBanglaDigits(cleanText(printer.phone)) : cleanText(printer.phone))]
            .filter((part) => part !== '').join(', '),
        words.quantity + ': ' + quantity + ' · ' + words.printedOn + ': ' + showDate(printer.date, lang),
    ];
}

/**
 * Breaks a text at its spaces into at most `most` lines that each pass `fits`, filling each line before the next.
 * Null when it cannot be done, so the caller can try smaller writing.
 */
export function wrapText(text: string, fits: (line: string) => boolean, most: number): string[] | null {
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(' ')) {
        const longer = line === '' ? word : line + ' ' + word;
        if (fits(longer)) {
            line = longer;
            continue;
        }
        if (line === '' || !fits(word)) return null;
        lines.push(line);
        line = word;
    }
    lines.push(line);

    return lines.length <= most ? lines : null;
}

/**
 * The paper and the ways a sheet is cut into slips: four, six, eight, ten or fourteen to an A4 sheet. Every layout keeps at
 * least 10 mm clear of the paper's edge and the slips apart from one another, and no slip is bigger than SLIP_MAX.
 * Measures are in millimetres.
 */
export type PerSheet = 4 | 6 | 8 | 10 | 14;
export const PER_SHEET_CHOICES: PerSheet[] = [4, 6, 8, 10, 14];
export const PAPER = { width: 210, height: 297 };
/**
 * The biggest a slip may be, long side by short side. The Union Parishad rules are reported to allow 5 x 3 inches
 * (127 x 76.2 mm) and the parliamentary rules 12 x 8 cm, so a slip stays inside both: 120 x 76 mm.
 */
export const SLIP_MAX = { long: 120, short: 76 };
export const LAYOUTS: Record<PerSheet, { columns: number; rows: number; width: number; height: number; gap: number }> = {
    14: { columns: 2, rows: 7, width: 92, height: 36, gap: 4 },
    10: { columns: 2, rows: 5, width: 92, height: 52, gap: 4 },
    8: { columns: 2, rows: 4, width: 90, height: 60, gap: 10 },
    6: { columns: 2, rows: 3, width: 92, height: 76, gap: 6 },
    4: { columns: 2, rows: 2, width: 76, height: 120, gap: 10 },
};

/** Where slip number `index` goes on its sheet, in millimetres from the top left; the next sheet starts again. */
export function slotOf(index: number, perSheet: PerSheet = 8): { x: number; y: number; width: number; height: number } {
    const layout = LAYOUTS[perSheet];
    const at = index % perSheet;
    const left = (PAPER.width - (layout.columns * layout.width + (layout.columns - 1) * layout.gap)) / 2;
    const top = (PAPER.height - (layout.rows * layout.height + (layout.rows - 1) * layout.gap)) / 2;

    return {
        x: left + (at % layout.columns) * (layout.width + layout.gap),
        y: top + Math.floor(at / layout.columns) * (layout.height + layout.gap),
        width: layout.width,
        height: layout.height,
    };
}

/** What of a voter may be printed beyond the number, the name and the polling centre. */
export type SlipField = 'father' | 'mother' | 'address' | 'area' | 'birth_date';
export const SLIP_FIELDS: SlipField[] = ['father', 'mother', 'address', 'area', 'birth_date'];

/** The chosen fields a slip of this size has room for: none at fourteen to a sheet, and no mother or area at eight or ten. */
export function shownFields(fields: SlipField[], perSheet: PerSheet): SlipField[] {
    if (perSheet === 14) return [];

    return fields.filter((field) => perSheet < 8 || (field !== 'mother' && field !== 'area'));
}

/** A voter with only what is to be printed. What is not chosen, or does not fit, is emptied before anything is drawn. */
export function trimVoter(voter: Voter, fields: SlipField[]): Voter {
    const keep = (field: SlipField, value: string | undefined) => (fields.includes(field) ? value ?? '' : '');

    return {
        ...voter, area: keep('area', voter.area), father: keep('father', voter.father), mother: keep('mother', voter.mother),
        address: keep('address', voter.address), birthDate: keep('birth_date', voter.birthDate),
    };
}
