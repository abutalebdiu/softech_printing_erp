/**
 * M09 candidate slip: a voter's details under a candidate's own photo, symbol and name, printed only with that
 * candidate's written approval. No party name and no leader's photo belong on it. This file is the pure part (the
 * designs, their places on the paper, the words and the bit packing), tested in Node. It has no value import from
 * another file; candidateDraw.ts draws and candidatePdf.ts builds the file.
 */
import type { SlipLang, Voter } from './model';

export type DesignId = 'tall' | 'banner' | 'symbol' | 'wide' | 'compact';
export const DESIGN_IDS: DesignId[] = ['tall', 'banner', 'symbol', 'wide', 'compact'];

export type Box = { x: number; y: number; width: number; height: number };

/**
 * One design, in millimetres. `top` is the candidate's part and `data` the voter's own lines, which is the only part
 * that differs from slip to slip. `placeFirst` puts the polling centre and area above the numbers, else below.
 */
export type Design = {
    width: number; height: number;
    paper: { width: number; height: number };
    columns: number; rows: number; gap: number;
    top: Box; data: Box; footer: Box;
    placeFirst: boolean;
    stackedNumbers: boolean;
    text: { row: number; name: number; number: number; label: number };
};

const PORTRAIT = { width: 210, height: 297 };
const LANDSCAPE = { width: 297, height: 210 };

const tall: Design = {
    width: 76, height: 120, paper: PORTRAIT, columns: 2, rows: 2, gap: 10,
    top: { x: 0, y: 0, width: 76, height: 66 }, data: { x: 0.6, y: 66.6, width: 74.8, height: 47 }, footer: { x: 0, y: 114, width: 76, height: 6 },
    placeFirst: true, stackedNumbers: true, text: { row: 3.4, name: 4.6, number: 5, label: 2.9 },
};

export const DESIGNS: Record<DesignId, Design> = {
    tall,
    banner: tall,
    symbol: tall,
    wide: {
        width: 120, height: 76, paper: LANDSCAPE, columns: 2, rows: 2, gap: 10,
        top: { x: 0, y: 0, width: 40, height: 70 }, data: { x: 40.6, y: 8.8, width: 78.8, height: 60.8 }, footer: { x: 0, y: 70, width: 120, height: 6 },
        placeFirst: false, stackedNumbers: true, text: { row: 3.5, name: 4.8, number: 5.2, label: 2.9 },
    },
    compact: {
        width: 92, height: 76, paper: PORTRAIT, columns: 2, rows: 3, gap: 6,
        top: { x: 0, y: 0, width: 92, height: 22 }, data: { x: 0.6, y: 22.6, width: 90.8, height: 47 }, footer: { x: 0, y: 70, width: 92, height: 6 },
        placeFirst: false, stackedNumbers: false, text: { row: 3.4, name: 4.3, number: 4.6, label: 3.1 },
    },
};

export const slipsPerPage = (id: DesignId) => DESIGNS[id].columns * DESIGNS[id].rows;

/** Where slip number `index` goes on its sheet, from the top left; the next sheet starts again. */
export function candidateSlot(index: number, id: DesignId): Box {
    const design = DESIGNS[id];
    const at = index % slipsPerPage(id);
    const left = (design.paper.width - (design.columns * design.width + (design.columns - 1) * design.gap)) / 2;
    const top = (design.paper.height - (design.rows * design.height + (design.rows - 1) * design.gap)) / 2;

    return {
        x: left + (at % design.columns) * (design.width + design.gap),
        y: top + Math.floor(at / design.columns) * (design.height + design.gap),
        width: design.width,
        height: design.height,
    };
}

/** What a person types and uploads for one candidate. The pictures are black-and-white data URLs, empty when none. */
export type Candidate = {
    design: DesignId;
    heading: string; place: string; name: string; post: string; symbolName: string; call: string;
    photo: string; symbol: string; poster: string;
};

export const CANDIDATE_LIMITS = { heading: 80, place: 60, name: 60, post: 50, symbolName: 30, call: 70 };
export const PICTURES = ['photo', 'symbol', 'poster'] as const;
export type PictureKind = (typeof PICTURES)[number];

export const candidateDefaults = {
    bn: { heading: 'আসন্ন ইউনিয়ন পরিষদ নির্বাচনে', posts: ['চেয়ারম্যান পদপ্রার্থী', 'সাধারণ সদস্য পদপ্রার্থী', 'সংরক্ষিত মহিলা সদস্য পদপ্রার্থী', 'মেয়র পদপ্রার্থী', 'কাউন্সিলর পদপ্রার্থী'] },
    en: { heading: 'Union Parishad election', posts: ['Candidate for Chairman', 'Candidate for Member', 'Candidate for reserved seat Member', 'Candidate for Mayor', 'Candidate for Councillor'] },
};

export function emptyCandidate(lang: SlipLang): Candidate {
    return {
        design: 'tall', heading: candidateDefaults[lang].heading, place: '', name: '', post: candidateDefaults[lang].posts[0],
        symbolName: '', call: '', photo: '', symbol: '', poster: '',
    };
}

/** The line that asks for the vote: what was typed, or else one made from the symbol's name. */
export function callLine(candidate: Candidate, lang: SlipLang): string {
    const typed = candidate.call.trim();
    const symbol = candidate.symbolName.trim();
    if (typed !== '' || symbol === '') return typed;

    return lang === 'bn' ? symbol + ' মার্কায় ভোট দিন' : 'Vote for ' + symbol;
}

/** A candidate kept on this computer, read back with care: anything unknown or unfit falls back to the empty value. */
export function readCandidate(stored: string | null, lang: SlipLang): Candidate {
    const candidate = emptyCandidate(lang);
    let found: unknown;
    try {
        found = JSON.parse(stored ?? '');
    } catch {
        return candidate;
    }
    if (typeof found !== 'object' || found === null) return candidate;
    const values = found as Record<string, unknown>;
    for (const key of Object.keys(CANDIDATE_LIMITS) as (keyof typeof CANDIDATE_LIMITS)[]) {
        const value = values[key];
        if (typeof value === 'string') candidate[key] = value.slice(0, CANDIDATE_LIMITS[key]);
    }
    for (const kind of PICTURES) {
        const value = values[kind];
        if (typeof value === 'string' && value.startsWith('data:image/')) candidate[kind] = value;
    }
    if (DESIGN_IDS.includes(values.design as DesignId)) candidate.design = values.design as DesignId;

    return candidate;
}

export type Row = { label: string; value: string };
export type CandidateContent = { centre: Row; area: Row; serial: Row; voterNo: Row; name: Row; father: Row; mother: Row; address: Row; date: Row };

/** The words of the model file that a candidate slip uses, passed in so this file imports nothing. */
export type CandidateWords = { centre: string; voterArea: string; serial: string; voterNoShort: string; name: string; father: string; mother: string; address: string; date: string };

/** One voter's lines. `digits` puts numbers in the slip's own digits; an empty value leaves its line out. */
export function candidateContent(voter: Voter, words: CandidateWords, digits: (text: string) => string, date: string): CandidateContent {
    return {
        centre: { label: words.centre, value: voter.centre },
        area: { label: words.voterArea, value: voter.area },
        serial: { label: words.serial, value: digits(voter.serial) },
        voterNo: { label: words.voterNoShort, value: digits(voter.voterNo) },
        name: { label: words.name, value: voter.name },
        father: { label: words.father, value: voter.father ?? '' },
        mother: { label: words.mother, value: voter.mother ?? '' },
        address: { label: words.address, value: voter.address ?? '' },
        date: { label: words.date, value: date },
    };
}

/**
 * A picture as one bit a dot, the way a PDF reads a black-and-white image: rows padded to whole bytes, the leftmost
 * dot in the highest bit, 1 for white. A voter's lines kept this way are a small fraction of the size of a JPEG.
 */
export function packBits(rgba: Uint8ClampedArray, width: number, height: number, threshold = 160): Uint8Array {
    const stride = Math.ceil(width / 8);
    const bytes = new Uint8Array(stride * height);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const at = (y * width + x) * 4;
            if (rgba[at] * 0.299 + rgba[at + 1] * 0.587 + rgba[at + 2] * 0.114 >= threshold) bytes[y * stride + (x >> 3)] |= 0x80 >> (x & 7);
        }
    }

    return bytes;
}

/** Turns a picture's colours into greys, in place: election printing is black and white. */
export function toGrey(rgba: Uint8ClampedArray): void {
    for (let at = 0; at < rgba.length; at += 4) {
        const grey = Math.round(rgba[at] * 0.299 + rgba[at + 1] * 0.587 + rgba[at + 2] * 0.114);
        rgba[at] = rgba[at + 1] = rgba[at + 2] = grey;
    }
}

/** An invented voter for the preview before anyone is in the batch. Not a real person or number. */
export function previewVoter(lang: SlipLang): Voter {
    return lang === 'bn'
        ? { serial: '125', name: 'নমুনা ভোটার', voterNo: '999999900125', centre: 'নমুনা সরকারি প্রাথমিক বিদ্যালয়', area: 'নমুনা উত্তর পাড়া, ওয়ার্ড ৩', father: 'নমুনা পিতা', mother: 'নমুনা মাতা', address: 'গ্রাম: নমুনাপুর, ডাকঘর: নমুনা বাজার' }
        : { serial: '125', name: 'Sample Voter', voterNo: '999999900125', centre: 'Sample Government Primary School', area: 'Sample North Para, Ward 3', father: 'Sample Father', mother: 'Sample Mother', address: 'Village: Samplepur, Post office: Sample Bazar' };
}
