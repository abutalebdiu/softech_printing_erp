/*
 * A cash memo, bill, challan or money receipt book: what one leaf looks like, how leaves share a printing sheet and
 * which number each place gets.
 */
import type { Picture, Shape } from '../press/draw';
import type { Box } from '../press/layout';
import { stretched } from '../press/stretch.ts';

export type MemoKind = 'memo' | 'bill' | 'challan' | 'receipt';
export type MemoSize = 'a5' | 'a6' | 'demy8';

export const memoKinds: MemoKind[] = ['memo', 'bill', 'challan', 'receipt'];

/** The leaf, the printing sheet it is cut from and how many go across and down. Millimetres. */
export const memoSizes: Record<MemoSize, { width: number; height: number; sheet: { width: number; height: number }; columns: number; rows: number }> = {
    a5: { width: 148, height: 210, sheet: { width: 297, height: 210 }, columns: 2, rows: 1 },
    a6: { width: 105, height: 148, sheet: { width: 210, height: 297 }, columns: 2, rows: 2 },
    // One eighth of a demy sheet (22½ × 17½ inch), trimmed.
    demy8: { width: 138, height: 216, sheet: { width: 571.5, height: 444.5 }, columns: 4, rows: 2 },
};

export const memoInks = ['#174ea6', '#0b6b3a', '#9b1c1c', '#111111'];
export const memoLimits = { rows: { min: 4, max: 24 }, leaves: { min: 10, max: 500 }, books: { min: 1, max: 500 }, serial: { min: 1, max: 999999 }, total: 10000 };

export type MemoShop = { name: string; tagline: string; owner: string; address: string; phone: string; note: string };

export type MemoDesign = {
    shop: MemoShop;
    kind: MemoKind;
    rows: number;
    rate: boolean;
    words: boolean;
    color: string;
    size: MemoSize;
    /** The logo as a `data:image/png` address, or null. */
    logo: string | null;
};

export type MemoWords = {
    kinds: Record<MemoKind, string>;
    duplicate: string;
    phone: string;
    serial: string;
    date: string;
    name: string;
    address: string;
    no: string;
    details: string;
    quantity: string;
    price: string;
    amount: string;
    total: string;
    inWords: string;
    buyer: string;
    seller: string;
    receipt: [string, string, string];
    taka: string;
};

const reference = { width: 148, height: 210 };
const dots: [number, number] = [0.4, 0.8];
const ink = '#111111';

/** Where the serial number is written on a leaf, in the leaf's own millimetres. */
export function serialSpot(size: MemoSize): { x: number; y: number; size: number } {
    const { width, height } = memoSizes[size];

    return { x: 24 * width / reference.width, y: 43.5 * height / reference.height, size: 4.2 * Math.min(width / reference.width, height / reference.height) };
}

export function memoShapes(design: MemoDesign, words: MemoWords, logo: Picture | null, copy: 'original' | 'duplicate'): Shape[] {
    const { shop, kind, color } = design;
    const text = (x: number, y: number, value: string, size: number, more: Partial<Extract<Shape, { kind: 'text' }>> = {}): Shape =>
        ({ kind: 'text', x, y, text: value, size, color, ...more });
    const rule = (x1: number, y1: number, x2: number, y2: number, line = 0.25, dash?: [number, number]): Shape =>
        ({ kind: 'line', x1, y1, x2, y2, stroke: color, line, dash });
    const shapes: Shape[] = [
        text(6, 8, shop.owner, 3.2, { max: 70 }),
        text(142, 8, shop.phone && `${words.phone}: ${shop.phone}`, 3.2, { align: 'right', max: 62 }),
        { kind: 'rect', x: 49, y: 10.5, width: 50, height: 6.5, fill: color, radius: 3.25 },
        text(74, 13.8, copy === 'duplicate' ? `${words.kinds[kind]} (${words.duplicate})` : words.kinds[kind], 3.8, { color: '#ffffff', bold: true, align: 'center', max: 46 }),
        text(74, 23.5, shop.name, 8.5, { bold: true, align: 'center', max: logo ? 106 : 136 }),
        text(74, 30.5, shop.tagline, 3.3, { align: 'center', max: logo ? 106 : 136 }),
        text(74, 35.5, shop.address, 3.3, { align: 'center', max: 136 }),
        rule(6, 39, 142, 39, 0.5),
        text(6, 43.5, `${words.serial}:`, 3.6, { bold: true, max: 17 }),
        text(142, 43.5, `${words.date}: ....................`, 3.6, { align: 'right', max: 60 }),
        text(6, 50, `${words.name}:`, 3.6, { max: 18 }),
        rule(25, 51.5, 142, 51.5, 0.2, dots),
        text(6, 56.5, `${words.address}:`, 3.6, { max: 18 }),
        rule(25, 58, 142, 58, 0.2, dots),
    ];
    if (logo) shapes.push({ kind: 'image', x: 6, y: 17, width: 14, height: 14, picture: logo, fit: 'contain' });

    const signatures = 197;
    const inWords = design.words && kind !== 'receipt';
    if (kind === 'receipt') {
        words.receipt.forEach((line, index) => {
            shapes.push(text(6, 72 + index * 16, line, 4.2, { max: 136 }), rule(6, 76 + index * 16, 142, 76 + index * 16, 0.2, dots));
        });
        shapes.push({ kind: 'rect', x: 6, y: 130, width: 55, height: 12, stroke: color, line: 0.6 }, text(10, 136, words.taka, 5, { bold: true }));
    } else {
        const top = 61;
        const bottom = inWords ? 176 : 182;
        const challan = kind === 'challan';
        const columns: { title: string; width: number }[] = [
            { title: words.no, width: 11 },
            { title: words.details, width: 0 },
            { title: words.quantity, width: 18 },
            ...(design.rate ? [{ title: words.price, width: 18 }] : []),
            ...(challan ? [] : [{ title: words.amount, width: 25 }]),
        ];
        columns[1].width = 136 - columns.reduce((sum, column) => sum + column.width, 0);
        const head = 7;
        const totalRow = challan ? 0 : 7;
        const body = bottom - top - head - totalRow;
        shapes.push({ kind: 'rect', x: 6, y: top, width: 136, height: head, fill: color });
        let x = 6;
        columns.forEach((column, index) => {
            shapes.push(text(x + column.width / 2, top + head / 2, column.title, 3.4, { color: '#ffffff', bold: true, align: 'center', max: column.width - 1 }));
            x += column.width;
            if (index < columns.length - 1) shapes.push(rule(x, top + head, x, top + head + body));
        });
        for (let row = 1; row < design.rows; row++) {
            shapes.push(rule(6, top + head + row * body / design.rows, 142, top + head + row * body / design.rows, 0.1, dots));
        }
        shapes.push({ kind: 'rect', x: 6, y: top, width: 136, height: bottom - top, stroke: color, line: 0.4 });
        if (totalRow) {
            const amount = columns[columns.length - 1].width;
            shapes.push(rule(6, bottom - totalRow, 142, bottom - totalRow, 0.4), rule(142 - amount, bottom - totalRow, 142 - amount, bottom, 0.4),
                text(142 - amount - 2, bottom - totalRow / 2, words.total, 3.6, { bold: true, align: 'right' }));
        }
        if (inWords) shapes.push(text(6, 183, `${words.inWords}:`, 3.4, { max: 24 }), rule(32, 184.5, 142, 184.5, 0.2, dots));
    }

    for (const [left, label] of [[6, words.buyer], [102, words.seller]] as const) {
        shapes.push(rule(left, signatures, left + 40, signatures, 0.3), text(left + 20, signatures + 3.5, label, 3.2, { align: 'center', max: 40 }));
    }
    shapes.push(text(74, 206, shop.note, 2.8, { color: ink, align: 'center', max: 136 }));

    return stretched(shapes, reference, memoSizes[design.size]);
}

export type MemoPlan = { total: number; first: number; last: number; perSheet: number; sheetsPerCopy: number; sheets: number };

export function memoPlan(size: MemoSize, books: number, leaves: number, serial: number, copies: 1 | 2): MemoPlan {
    const { columns, rows } = memoSizes[size];
    const total = books * leaves;
    const perSheet = columns * rows;
    const sheetsPerCopy = Math.ceil(total / perSheet);

    return { total, first: serial, last: serial + total - 1, perSheet, sheetsPerCopy, sheets: sheetsPerCopy * copies };
}

/** Where the leaves lie on a printing sheet: touching, so one cut parts two, with the block in the middle. */
export function memoPlaces(size: MemoSize): Box[] {
    const { width, height, sheet, columns, rows } = memoSizes[size];
    const left = (sheet.width - columns * width) / 2;
    const top = (sheet.height - rows * height) / 2;

    return Array.from({ length: columns * rows }, (_, index) => ({
        x: left + (index % columns) * width, y: top + Math.floor(index / columns) * height, width, height,
    }));
}

/**
 * The number printed at one place of one sheet, so that the stacks cut from the pile are in order and only need to be
 * put one under another; null for a place left unused.
 */
export function serialAt(plan: MemoPlan, sheet: number, place: number): number | null {
    const index = place * plan.sheetsPerCopy + sheet;

    return index < plan.total ? plan.first + index : null;
}

/** At least four figures: 7 is written 0007. */
export function serialText(value: number): string {
    return String(value).padStart(4, '0');
}
