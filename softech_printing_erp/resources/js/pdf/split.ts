/** How the listed pages become one PDF or several. A "place" is a page's number in the list, counted from 1. */
import { toAsciiDigits } from '../layouts/digits.ts';

export type SplitMode = 'one' | 'each' | 'ranges';

/** One file of the download: its name and the places of its pages. */
export type Part = { name: string; places: number[] };

const MOST_RANGES = 100;

/** "1-3, 5, ৭-৯" as lists of places. Null when any of it cannot be read or names a page that is not there. */
export function parseRanges(text: string, count: number): number[][] | null {
    const pieces = toAsciiDigits(text).split(',').map((piece) => piece.trim()).filter(Boolean);
    if (!pieces.length || pieces.length > MOST_RANGES) return null;

    const ranges: number[][] = [];
    for (const piece of pieces) {
        const match = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(piece);
        if (!match) return null;
        const first = Number(match[1]);
        const last = Number(match[2] ?? match[1]);
        if (first < 1 || last < first || last > count) return null;
        ranges.push(Array.from({ length: last - first + 1 }, (_, at) => first + at));
    }

    return ranges;
}

const numbered = (prefix: string, number: number, digits: number) => prefix + String(number).padStart(digits, '0') + '.pdf';

/** Places written briefly: 1, 2, 3 and 5 as "1-3, 5". `write` puts one number into the reader's digits. */
export function placesText(places: number[], write: (place: number) => string): string {
    const runs: [number, number][] = [];
    for (const place of places) {
        const run = runs.at(-1);
        if (run && place === run[1] + 1) run[1] = place;
        else runs.push([place, place]);
    }

    return runs.map(([first, last]) => first === last ? write(first) : write(first) + '-' + write(last)).join(', ');
}

/** `included` says, for each place, whether the page is ticked. A page without a tick goes into no file. */
export function splitParts(mode: SplitMode, included: boolean[], ranges: number[][] | null, oneName: string): Part[] {
    const ticked = included.flatMap((yes, at) => yes ? [at + 1] : []);
    if (mode === 'each') return ticked.map((place) => ({ name: numbered('page-', place, 3), places: [place] }));
    if (mode === 'ranges') {
        return (ranges ?? []).map((range) => range.filter((place) => included[place - 1])).filter((places) => places.length > 0)
            .map((places, at) => ({ name: numbered('part-', at + 1, 2), places }));
    }

    return ticked.length ? [{ name: oneName, places: ticked }] : [];
}
