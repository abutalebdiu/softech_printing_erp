/* Reading a list of people from a CSV file, and matching their photos to them. No browser code. */
import { toAsciiDigits } from '../layouts/digits.ts';

export type Person = { name: string; roll: string; group: string; extra: string };
export type Field = keyof Person;
/** Which column each field is read from; -1 for none. */
export type Mapping = Record<Field, number>;

export const fields: Field[] = ['name', 'roll', 'group', 'extra'];
export const rowLimit = 500;

export type CsvIssue = 'encoding' | 'empty' | 'tooMany';

export class CsvError extends Error {
    // Not a parameter property: the tests run the file with its types only stripped.
    readonly code: CsvIssue;

    constructor(code: CsvIssue) {
        super(code);
        this.code = code;
    }
}

/**
 * Excel writes "CSV UTF-8" or "Unicode text"; both are read. Its plain "CSV" uses an old code page that cannot hold
 * Bangla, and is refused rather than shown as garbage.
 */
export function decodeText(bytes: Uint8Array): string {
    const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : null;
    try {
        return new TextDecoder(utf16 ?? 'utf-8', { fatal: true }).decode(bytes);
    } catch {
        throw new CsvError('encoding');
    }
}

function delimiterOf(text: string): string {
    const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
    let quoted = false;
    for (const character of text) {
        if (character === '"') quoted = !quoted;
        else if (!quoted && (character === '\n' || character === '\r')) break;
        else if (!quoted && character in counts) counts[character]++;
    }

    return Object.keys(counts).reduce((best, next) => counts[next] > counts[best] ? next : best, ',');
}

/** Rows of cells. A quoted cell may hold the delimiter, a new line or a doubled quote. Empty rows are dropped. */
export function parseCsv(text: string): string[][] {
    const delimiter = delimiterOf(text);
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = '';
    let quoted = false;
    const endCell = () => {
        row.push(cell.trim());
        cell = '';
    };
    const endRow = () => {
        endCell();
        if (row.some((value) => value !== '')) rows.push(row);
        row = [];
    };
    for (let index = 0; index < text.length; index++) {
        const character = text[index];
        if (quoted) {
            if (character !== '"') {
                cell += character;
            } else if (text[index + 1] === '"') {
                cell += '"';
                index++;
            } else {
                quoted = false;
            }
        } else if (character === '"' && cell === '') {
            quoted = true;
        } else if (character === delimiter) {
            endCell();
        } else if (character === '\n') {
            endRow();
        } else if (character !== '\r') {
            cell += character;
        }
    }
    endRow();

    return rows;
}

const headerWords: [Field, RegExp][] = [
    ['name', /name|নাম|student|ছাত্র|শিক্ষার্থী|কর্মী/i],
    ['extra', /blood|রক্ত|mobile|phone|মোবাইল|ফোন|extra/i],
    ['roll', /roll|^id|_id| id|রোল|আইডি|নম্বর|serial|ক্রমিক/i],
    ['group', /class|section|group|designation|post|batch|শ্রেণি|শ্রেণী|পদ|বিভাগ|শাখা/i],
];

/**
 * The first row is read as headings when a column of it is recognised; without any, every row is a person and the
 * columns are taken in order.
 */
export function guessMapping(first: string[]): { mapping: Mapping; hasHeader: boolean } {
    const mapping: Mapping = { name: -1, roll: -1, group: -1, extra: -1 };
    const used = new Set<number>();
    for (const [field, pattern] of headerWords) {
        const column = first.findIndex((heading, index) => !used.has(index) && pattern.test(heading));
        if (column >= 0) {
            mapping[field] = column;
            used.add(column);
        }
    }
    if (used.size) return { mapping, hasHeader: true };

    return { mapping: { name: 0, roll: first.length > 1 ? 1 : -1, group: first.length > 2 ? 2 : -1, extra: first.length > 3 ? 3 : -1 }, hasHeader: false };
}

export function toPeople(rows: string[][], mapping: Mapping): Person[] {
    const cell = (row: string[], column: number) => column >= 0 ? (row[column] ?? '').trim() : '';

    return rows
        .map((row) => ({ name: cell(row, mapping.name), roll: cell(row, mapping.roll), group: cell(row, mapping.group), extra: cell(row, mapping.extra) }))
        .filter((person) => fields.some((field) => person[field] !== ''));
}

/** The rows of a file and how its columns are read, or an error naming why it cannot be used. */
export function readList(bytes: Uint8Array): { headings: string[]; rows: string[][]; mapping: Mapping } {
    const all = parseCsv(decodeText(bytes));
    if (!all.length) throw new CsvError('empty');
    const { mapping, hasHeader } = guessMapping(all[0]);
    const rows = hasHeader ? all.slice(1) : all;
    if (!rows.length) throw new CsvError('empty');
    if (rows.length > rowLimit) throw new CsvError('tooMany');
    const width = Math.max(...all.map((row) => row.length));
    const headings = Array.from({ length: width }, (_, index) => hasHeader ? all[0][index] ?? '' : '');

    return { headings, rows, mapping };
}

/** An empty file with the headings, marked as UTF-8 so Excel reads Bangla. */
export function templateCsv(headings: string[]): string {
    return '﻿' + headings.map((heading) => '"' + heading.replaceAll('"', '""') + '"').join(',') + '\r\n';
}

const rollKey = (value: string) => toAsciiDigits(value).trim().toLowerCase();

/** A photo named after a roll number (101.jpg) belongs to that person. Returns the file index for each person. */
export function matchPhotos(people: Person[], fileNames: string[]): (number | null)[] {
    const files = new Map(fileNames.map((name, index) => [rollKey(name.replace(/\.[^.]*$/, '')), index]));

    return people.map((person) => person.roll === '' ? null : files.get(rollKey(person.roll)) ?? null);
}
