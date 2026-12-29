/**
 * M09 candidate slip: a voter's details under a candidate's own photo, symbol and name. No party name and no leader's
 * photo belong on it. This file is the pure part (the designs, their places on the paper, the words and the bit
 * packing), tested in Node. It has no value import from another file; candidateDraw.ts draws and candidatePdf.ts
 * builds the file.
 */
import type { PerSheet, SlipLang, Voter } from './model';

export type DesignId = 'tall' | 'banner' | 'symbol' | 'wide' | 'compact';
export const DESIGN_IDS: DesignId[] = ['tall', 'banner', 'symbol', 'wide', 'compact'];

export type Box = { x: number; y: number; width: number; height: number };

/**
 * One design at one size, in millimetres. `top` is the candidate's part and `data` the voter's own lines, which is the
 * only part that differs from slip to slip. `shape` says how the candidate's part is drawn and `look` which design was
 * chosen. `placeFirst` puts the polling centre and area above the numbers, else below.
 */
export type Design = {
    shape: DesignId | 'strip';
    look: DesignId;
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
    shape: 'tall', look: 'tall', width: 76, height: 120, paper: PORTRAIT, columns: 2, rows: 2, gap: 10,
    top: { x: 0, y: 0, width: 76, height: 66 }, data: { x: 0.6, y: 66.6, width: 74.8, height: 47 }, footer: { x: 0, y: 114, width: 76, height: 6 },
    placeFirst: true, stackedNumbers: true, text: { row: 3.4, name: 4.6, number: 5, label: 2.9 },
};

/** Each design at the size it was made for: four to a sheet, except `compact`, which is six to a sheet. */
export const DESIGNS: Record<DesignId, Design> = {
    tall,
    banner: { ...tall, shape: 'banner', look: 'banner' },
    symbol: { ...tall, shape: 'symbol', look: 'symbol' },
    wide: {
        shape: 'wide', look: 'wide', width: 120, height: 76, paper: LANDSCAPE, columns: 2, rows: 2, gap: 10,
        top: { x: 0, y: 0, width: 40, height: 70 }, data: { x: 40.6, y: 8.8, width: 78.8, height: 60.8 }, footer: { x: 0, y: 70, width: 120, height: 6 },
        placeFirst: false, stackedNumbers: true, text: { row: 3.5, name: 4.8, number: 5.2, label: 2.9 },
    },
    compact: {
        shape: 'compact', look: 'compact', width: 92, height: 76, paper: PORTRAIT, columns: 2, rows: 3, gap: 6,
        top: { x: 0, y: 0, width: 92, height: 22 }, data: { x: 0.6, y: 22.6, width: 90.8, height: 47 }, footer: { x: 0, y: 70, width: 92, height: 6 },
        placeFirst: false, stackedNumbers: false, text: { row: 3.4, name: 4.3, number: 4.6, label: 3.1 },
    },
};

/** The other sizes: how many rows of two, the size of a slip, the space between slips and the paper they are laid on. */
const STRIPS: Record<PerSheet, { rows: number; width: number; height: number; gap: number; paper: { width: number; height: number } }> = {
    4: { rows: 2, width: 120, height: 76, gap: 10, paper: LANDSCAPE },
    6: { rows: 3, width: 92, height: 76, gap: 6, paper: PORTRAIT },
    8: { rows: 4, width: 92, height: 60, gap: 4, paper: PORTRAIT },
    10: { rows: 5, width: 92, height: 52, gap: 4, paper: PORTRAIT },
    14: { rows: 7, width: 92, height: 36, gap: 4, paper: PORTRAIT },
};

/** The layout for a size no design was drawn for: the candidate in a column on the left, the voter beside it. */
function strip(look: DesignId, size: PerSheet): Design {
    const { rows, width, height, gap, paper } = STRIPS[size];
    const column = size === 4 ? 40 : 33;
    const foot = 6;
    const head = 5;
    const text = size >= 10
        ? { row: 2.9, name: 3.5, number: 3.5, label: 2.4 }
        : size === 8 ? { row: 3.1, name: 3.8, number: 4, label: 2.5 } : { row: 3.4, name: 4.3, number: 4.6, label: 2.9 };

    return {
        shape: 'strip', look, width, height, paper, columns: 2, rows, gap,
        top: { x: 0, y: 0, width: column, height: height - foot },
        data: { x: column + 0.6, y: head + 0.4, width: width - column - 1.2, height: height - foot - head - 0.8 },
        footer: { x: 0, y: height - foot, width, height: foot },
        placeFirst: false, stackedNumbers: size <= 6, text,
    };
}

/** How one design is laid out when this many slips go on a sheet. */
export function designFor(id: DesignId, size: PerSheet): Design {
    const made = id === 'compact' ? 6 : 4;

    return size === made ? DESIGNS[id] : strip(id, size);
}

export const slipsPerPage = (design: Design) => design.columns * design.rows;

/** Where slip number `index` goes on its sheet, from the top left; the next sheet starts again. */
export function candidateSlot(index: number, design: Design): Box {
    const at = index % slipsPerPage(design);
    const left = (design.paper.width - (design.columns * design.width + (design.columns - 1) * design.gap)) / 2;
    const top = (design.paper.height - (design.rows * design.height + (design.rows - 1) * design.gap)) / 2;

    return {
        x: left + (at % design.columns) * (design.width + design.gap),
        y: top + Math.floor(at / design.columns) * (design.height + design.gap),
        width: design.width,
        height: design.height,
    };
}

/** What is printed for one candidate. The pictures are black-and-white data URLs, empty when there is none. */
export type Candidate = {
    design: DesignId;
    heading: string; place: string; name: string; post: string; symbolName: string; call: string;
    photo: string; symbol: string; poster: string;
};

export const PICTURES = ['photo', 'symbol', 'poster'] as const;
export type PictureKind = (typeof PICTURES)[number];

/** The posts a candidate can stand for, as the server names them, in the order the pages list them. */
export const ROLES = ['chairman', 'member', 'reserved', 'mayor', 'councillor'] as const;
export type Role = (typeof ROLES)[number];
/** Posts elected by a whole union or town, so no ward is asked for. */
export const ROLES_WITHOUT_WARD: Role[] = ['chairman', 'mayor'];
/** Posts of a union; the others belong to a town, whose name is not followed by the word union. */
const UNION_ROLES: Role[] = ['chairman', 'member', 'reserved'];

export const candidateDefaults = {
    bn: {
        heading: 'আসন্ন ইউনিয়ন পরিষদ নির্বাচনে',
        roles: ['চেয়ারম্যান', 'সাধারণ সদস্য (মেম্বার)', 'সংরক্ষিত মহিলা সদস্য', 'মেয়র', 'কাউন্সিলর'],
        posts: ['চেয়ারম্যান পদপ্রার্থী', 'সাধারণ সদস্য পদপ্রার্থী', 'সংরক্ষিত মহিলা সদস্য পদপ্রার্থী', 'মেয়র পদপ্রার্থী', 'কাউন্সিলর পদপ্রার্থী'],
    },
    en: {
        heading: 'Union Parishad election',
        roles: ['Chairman', 'Member', 'Reserved seat member', 'Mayor', 'Councillor'],
        posts: ['Candidate for Chairman', 'Candidate for Member', 'Candidate for reserved seat Member', 'Candidate for Mayor', 'Candidate for Councillor'],
    },
};

/** A candidate as the server sends one. */
export type SavedCandidate = {
    id: number; name: string; role: Role; union_name: string; ward: string; symbol_name: string; phone: string; address: string;
    heading: string; call_line: string; vote_date: string; note: string; has_photo: boolean; has_symbol: boolean; has_poster: boolean;
};
export type CandidatePictures = { photo: string; symbol: string; poster: string };

/** Where a candidate stands: the union (or town) and the ward, in the slip's words and digits. */
export function placeOf(candidate: Pick<SavedCandidate, 'role' | 'union_name' | 'ward'>, lang: SlipLang): string {
    const digits = (text: string) => (lang === 'bn' ? text.replace(/[0-9]/g, (digit) => String.fromCharCode(0x09e6 + Number(digit))) : text);
    const union = candidate.union_name.trim();
    const ward = candidate.ward.trim();
    const unionWord = lang === 'bn' ? 'ইউনিয়ন' : 'Union';
    const wardWord = lang === 'bn' ? 'ওয়ার্ড' : 'Ward';
    const named = union === '' || !UNION_ROLES.includes(candidate.role) || union.normalize('NFC').includes(unionWord.normalize('NFC')) ? union : union + ' ' + unionWord;
    // A ward typed as a number gets the word in front of it; anything else is printed as typed.
    const at = /^[0-9\u09e6-\u09ef]+$/.test(ward) ? wardWord + ' ' + digits(ward) : ward;

    return [named, at].filter((part) => part !== '').join(', ');
}

/** What a slip prints for a saved candidate. The post and, unless one was typed, the heading are in the slip's language. */
export function toDrawing(saved: SavedCandidate, pictures: CandidatePictures, design: DesignId, lang: SlipLang): Candidate {
    const words = candidateDefaults[lang];

    return {
        design,
        heading: saved.heading || words.heading,
        place: placeOf(saved, lang),
        name: saved.name,
        post: words.posts[ROLES.indexOf(saved.role)] ?? '',
        symbolName: saved.symbol_name,
        call: saved.call_line,
        ...pictures,
    };
}

/** The line that asks for the vote: what was typed, or else one made from the symbol's name. */
export function callLine(candidate: Pick<Candidate, 'call' | 'symbolName'>, lang: SlipLang): string {
    const typed = candidate.call.trim();
    const symbol = candidate.symbolName.trim();
    if (typed !== '' || symbol === '') return typed;

    return lang === 'bn' ? symbol + ' মার্কায় ভোট দিন' : 'Vote for ' + symbol;
}

export type Row = { label: string; value: string };
export type CandidateContent = { centre: Row; area: Row; serial: Row; voterNo: Row; name: Row; father: Row; mother: Row; birth: Row; address: Row; date: Row };

/** The words of the model file that a candidate slip uses, passed in so this file imports nothing. */
export type CandidateWords = { centre: string; voterArea: string; serial: string; voterNoShort: string; name: string; father: string; mother: string; birth: string; address: string; date: string };

/**
 * One voter's lines. `digits` puts numbers in the slip's own digits; `born` and `date` are already written as the slip
 * prints them. An empty value leaves its line out.
 */
export function candidateContent(voter: Voter, words: CandidateWords, digits: (text: string) => string, born: string, date: string): CandidateContent {
    return {
        centre: { label: words.centre, value: voter.centre },
        area: { label: words.voterArea, value: voter.area },
        serial: { label: words.serial, value: digits(voter.serial) },
        voterNo: { label: words.voterNoShort, value: digits(voter.voterNo) },
        name: { label: words.name, value: voter.name },
        father: { label: words.father, value: voter.father ?? '' },
        mother: { label: words.mother, value: voter.mother ?? '' },
        birth: { label: words.birth, value: born },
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

/** An invented voter for the preview before a list is chosen. Not a real person or number. */
export function previewVoter(lang: SlipLang): Voter {
    return lang === 'bn'
        ? { serial: '125', name: 'নমুনা ভোটার', voterNo: '999999900125', centre: 'নমুনা সরকারি প্রাথমিক বিদ্যালয়', area: 'নমুনা উত্তর পাড়া', father: 'নমুনা পিতা', mother: 'নমুনা মাতা', address: 'গ্রাম: নমুনাপুর, ডাকঘর: নমুনা বাজার', birthDate: '1980-01-01' }
        : { serial: '125', name: 'Sample Voter', voterNo: '999999900125', centre: 'Sample Government Primary School', area: 'Sample North Para', father: 'Sample Father', mother: 'Sample Mother', address: 'Village: Samplepur, Post office: Sample Bazar', birthDate: '1980-01-01' };
}
