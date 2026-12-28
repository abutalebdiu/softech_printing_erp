/** What the print-order screen works out before anything is drawn: which pages, and in what order they go to paper. */

/** The most pages one press of a print button sends: each one is drawn as a picture and held in memory. */
export const PRINT_PAGE_LIMIT = 200;
export const MAX_COPIES = 99;

/** Paper in millimetres, upright. */
export const papers = {
    A4: { width: 210, height: 297 },
    A3: { width: 297, height: 420 },
    Legal: { width: 216, height: 356 },
    '4x6': { width: 102, height: 152 },
} as const;

export type Paper = keyof typeof papers;
export type Sides = 1 | 2;

const plainDigits = (text: string) => text.replace(/[০-৯]/g, (digit) => String('০১২৩৪৫৬৭৮৯'.indexOf(digit)));

/** What was typed in "which pages", with Bangla digits read as the same numbers and spaces dropped. */
export function cleanRange(text: string): string {
    return plainDigits(text).replace(/\s+/g, '');
}

/** The digits of what was typed for a number of copies: two at most, which is as far as a print goes. */
export function typedCopies(text: string): string {
    return plainDigits(text).replace(/[^0-9]/g, '').slice(0, 2);
}

/** The pages asked for, in order and once each. Empty asks for every page; null means it cannot be read or names none. */
export function chosenPages(range: string, total: number): number[] | null {
    const text = cleanRange(range);
    const all = Array.from({ length: total }, (_, index) => index + 1);
    if (text === '') return all;
    if (!/^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(text)) return null;
    const wanted = new Set<number>();
    for (const part of text.split(',')) {
        const [from, to = from] = part.split('-').map(Number);
        for (let page = Math.max(1, from); page <= Math.min(to, total); page++) wanted.add(page);
    }

    return wanted.size === 0 ? null : all.filter((page) => wanted.has(page));
}

/** Sheets of paper one file takes. Every copy starts on a sheet of its own. */
export function sheetCount(pages: number, copies: number, sides: Sides): number {
    return Math.ceil(pages / sides) * copies;
}

/**
 * Every page as it goes to the printer: each copy of each file in turn. On both sides of the paper a copy with an odd
 * number of pages is followed by a blank (null), so that the next one does not start on its last sheet's back.
 */
export function printSequence(files: { pages: number[]; copies: number }[], sides: Sides): ({ file: number; page: number } | null)[] {
    const sequence: ({ file: number; page: number } | null)[] = [];
    files.forEach(({ pages, copies }, file) => {
        for (let copy = 0; copy < copies; copy++) {
            sequence.push(...pages.map((page) => ({ file, page })));
            if (sides === 2 && pages.length % 2 === 1) sequence.push(null);
        }
    });
    // Nothing follows the last copy, so a blank there would only risk an empty sheet.
    if (sequence.at(-1) === null) sequence.pop();

    return sequence;
}
