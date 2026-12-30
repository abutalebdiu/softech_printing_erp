/*
 * Six looks for a memo leaf, on the 148 × 210 reference leaf. A look draws the head of the leaf and says how the table's
 * head is filled; the lines below are the same in all of them, so that the serial number is always in its place. All of
 * them print in one ink: the lighter parts are screens of it.
 */
import type { Picture, Shape } from '../press/draw';
import { area, box, outline, rule, say } from '../press/shapes.ts';
import { tint } from '../press/tint.ts';
import type { MemoShop } from './design';

export const memoStyles = ['classic', 'band', 'left', 'frame', 'corner', 'tint'] as const;
export type MemoStyle = (typeof memoStyles)[number];

/** `title` is the kind of book as printed, `phone` the phone line; both ready to write. */
export type MemoHead = { shop: MemoShop; color: string; title: string; phone: string; logo: Picture | null };

export type MemoLook = {
    head: (parts: MemoHead) => Shape[];
    /** The table's head: filled with the ink, with a screen of it, or left open over a line. */
    table: 'solid' | 'screen' | 'open';
    signatures: number;
    note: { y: number; max: number };
};

const white = '#ffffff';
const usual = { signatures: 197, note: { y: 206, max: 136 } };

const mark = (logo: Picture | null, x: number, y: number, side: number): Shape[] =>
    logo ? [{ kind: 'image', x, y, width: side, height: side, picture: logo, fit: 'contain' }] : [];

/** The logo on a white patch, for a head that has a ground of ink. */
const patch = (logo: Picture | null, x: number, y: number, side: number): Shape[] =>
    logo ? [box(x, y, side, side, white, 1.5), ...mark(logo, x + 1, y + 1, side - 2)] : [];

/** The kind of book in a filled pill, `y` being its top. */
const pill = (title: string, color: string, y: number): Shape[] => [
    box(49, y, 50, 6.5, color, 3.25),
    say(74, y + 3.3, title, 3.8, white, { bold: true, max: 46 }),
];

export const memoLooks: Record<MemoStyle, MemoLook> = {
    classic: {
        ...usual,
        table: 'solid',
        head: ({ shop, color, title, phone, logo }) => [
            say(6, 8, shop.owner, 3.2, color, { align: 'left', max: 40 }),
            say(142, 8, phone, 3.2, color, { align: 'right', max: 41 }),
            ...pill(title, color, 10.5),
            say(74, 23.5, shop.name, 8.5, color, { bold: true, max: logo ? 106 : 136 }),
            say(74, 30.5, shop.tagline, 3.3, color, { max: logo ? 106 : 136 }),
            say(74, 35.5, shop.address, 3.3, color, { max: 136 }),
            rule(6, 39, 142, 39, color, 0.5),
            ...mark(logo, 6, 17, 14),
        ],
    },
    band: {
        ...usual,
        table: 'solid',
        head: ({ shop, color, title, phone, logo }) => [
            box(6, 4, 136, 29.5, color, 2),
            say(10, 8, shop.owner, 3, white, { align: 'left', max: 62 }),
            say(138, 8, phone, 3, white, { align: 'right', max: 60 }),
            say(74, 16, shop.name, 8.5, white, { bold: true, max: logo ? 100 : 128 }),
            say(74, 23, shop.tagline, 3.3, white, { max: logo ? 100 : 128 }),
            box(49, 26, 50, 6, white, 3),
            say(74, 29.1, title, 3.6, color, { bold: true, max: 46 }),
            say(74, 36.2, shop.address, 3.2, color, { max: 136 }),
            rule(6, 39, 142, 39, color, 0.3),
            ...patch(logo, 9, 12, 15),
        ],
    },
    left: {
        ...usual,
        table: 'solid',
        head: ({ shop, color, title, phone, logo }) => {
            const left = logo ? 29 : 6;
            const more = { align: 'left' as const, max: 100 - left };

            return [
                ...mark(logo, 6, 8, 20),
                say(left, 13, shop.name, 8, color, { ...more, bold: true }),
                say(left, 21, shop.tagline, 3.3, color, more),
                say(left, 27, shop.address, 3.3, color, more),
                box(104, 7, 38, 9, color, 1.5),
                say(123, 11.5, title, 3.8, white, { bold: true, max: 35 }),
                say(142, 22, shop.owner, 3.2, color, { align: 'right', max: 38 }),
                say(142, 27.5, phone, 3.2, color, { align: 'right', max: 40 }),
                rule(6, 36.8, 142, 36.8, color, 1),
                rule(6, 38.8, 142, 38.8, color, 0.25),
            ];
        },
    },
    frame: {
        table: 'open',
        signatures: 195,
        note: { y: 202.6, max: 130 },
        head: ({ shop, color, title, phone, logo }) => [
            outline(3, 3, 142, 204, color, 0.8),
            outline(4.4, 4.4, 139.2, 201.2, color, 0.2),
            say(8, 9, shop.owner, 3.2, color, { align: 'left', max: 38 }),
            say(140, 9, phone, 3.2, color, { align: 'right', max: 40 }),
            outline(49, 8, 50, 6.5, color, 0.5, 1.5),
            say(74, 11.3, title, 3.8, color, { bold: true, max: 46 }),
            say(74, 21.5, shop.name, 8.5, color, { bold: true, max: logo ? 104 : 132 }),
            say(74, 28.5, shop.tagline, 3.3, color, { max: logo ? 104 : 132 }),
            say(74, 33.5, shop.address, 3.3, color, { max: 132 }),
            rule(8, 39, 70, 39, color, 0.3),
            rule(78, 39, 140, 39, color, 0.3),
            area(color, [74, 37.4], [75.8, 39], [74, 40.6], [72.2, 39]),
            ...mark(logo, 8, 17, 14),
        ],
    },
    corner: {
        table: 'solid',
        signatures: 197,
        note: { y: 206, max: 116 },
        head: ({ shop, color, title, phone, logo }) => [
            area(tint(color, 0.35), [0, 0], [23, 0], [0, 23]),
            area(color, [0, 0], [16, 0], [0, 16]),
            area(tint(color, 0.35), [148, 0], [125, 0], [148, 23]),
            area(color, [148, 0], [132, 0], [148, 16]),
            area(color, [0, 210], [0, 199], [11, 210]),
            area(color, [148, 210], [137, 210], [148, 199]),
            ...pill(title, color, 4.5),
            say(74, 18, shop.name, 8.5, color, { bold: true, max: logo ? 94 : 104 }),
            say(74, 25, shop.tagline, 3.3, color, { max: logo ? 94 : 104 }),
            say(74, 30, shop.address, 3.3, color, { max: logo ? 94 : 130 }),
            box(6, 33, 136, 6, tint(color, 0.14), 1),
            say(9, 36, shop.owner, 3.2, color, { align: 'left', max: 66 }),
            say(139, 36, phone, 3.2, color, { align: 'right', max: 60 }),
            ...mark(logo, 11, 18, 13),
        ],
    },
    tint: {
        ...usual,
        table: 'screen',
        head: ({ shop, color, title, phone, logo }) => [
            box(6, 5, 136, 31, tint(color, 0.13), 2.5),
            say(10, 9.5, shop.owner, 3.2, color, { align: 'left', max: 62 }),
            say(138, 9.5, phone, 3.2, color, { align: 'right', max: 60 }),
            say(74, 17.5, shop.name, 8.5, color, { bold: true, max: logo ? 102 : 128 }),
            say(74, 24.5, shop.tagline, 3.3, color, { max: logo ? 102 : 128 }),
            say(74, 29.8, shop.address, 3.3, color, { max: logo ? 102 : 128 }),
            ...pill(title, color, 33),
            ...patch(logo, 9, 14, 15),
        ],
    },
};
