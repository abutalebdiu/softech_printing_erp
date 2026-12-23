import type { ImageBox } from '../photo/exports';
import { papers, type Dimensions, type Point } from '../photo/geometry';

export type Side = 'front' | 'back';
export type Arrangement = 'side-by-side' | 'stacked';
export type Quad = [Point, Point, Point, Point];
export type CardSheet = { capacity: number; copies: number; boxes: Record<Side, ImageBox[]> };

export const cardSize = { width: 85.60, height: 53.98 };
// Passport data page (125 x 88 mm) and an A4 certificate shrunk to the 190 mm printable width.
export const cardPresets = {
    standard: cardSize,
    passport: { width: 125, height: 88 },
    birth: { width: 190, height: 268.71 },
} satisfies Record<string, Dimensions>;
export type CardPreset = keyof typeof cardPresets;
export const a4 = papers.a4;
export const cardCorners: Quad = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];

export function measuredMm(raw: string, max: number): number | null {
    const ascii = raw.trim().replace(/[০-৯]/g, (digit) => String('০১২৩৪৫৬৭৮৯'.indexOf(digit)));
    if (!/^[0-9]{1,3}(?:\.[0-9]{1,2})?$/.test(ascii)) return null;
    const value = Number(ascii);
    return value >= 10 && value <= max ? value : null;
}

export function validCorners(corners: Quad): boolean {
    return corners.every((point, index) => {
        const next = corners[(index + 1) % 4];
        const last = corners[(index + 2) % 4];
        return (next.x - point.x) * (last.y - next.y) - (next.y - point.y) * (last.x - next.x) > 0.001;
    });
}

export function normalisedPoint(ref: DOMRect, x: number, y: number): Point {
    return { x: clampFraction((x - ref.left) / ref.width), y: clampFraction((y - ref.top) / ref.height) };
}

export function clampFraction(value: number): number {
    return Math.max(0, Math.min(1, value));
}

export function cardSheet(card: Dimensions, sides: Side[], arrangement: Arrangement, count: number): CardSheet {
    const boxes: CardSheet['boxes'] = { front: [], back: [] };
    const margin = 10;
    const gap = 8;
    const hasPair = sides.length === 2;
    const horizontal = hasPair && arrangement === 'side-by-side';
    const groupWidth = horizontal ? card.width * 2 + gap : card.width;
    const groupHeight = hasPair && !horizontal ? card.height * 2 + gap : card.height;
    if (!sides.length || groupWidth > a4.width - margin * 2) return { capacity: 0, copies: 0, boxes };

    const capacity = Math.max(0, Math.floor((a4.height - margin * 2 + gap) / (groupHeight + gap)));
    const copies = Math.min(count, capacity);
    const top = (a4.height - (copies * groupHeight + Math.max(0, copies - 1) * gap)) / 2;
    const left = (a4.width - groupWidth) / 2;
    for (let copy = 0; copy < copies; copy++) {
        const y = top + copy * (groupHeight + gap);
        sides.forEach((side, index) => boxes[side].push({
            ...card,
            x: left + (horizontal ? index * (card.width + gap) : 0),
            y: y + (hasPair && !horizontal ? index * (card.height + gap) : 0),
        }));
    }

    return { capacity, copies, boxes };
}
