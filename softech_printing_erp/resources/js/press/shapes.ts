/* Short ways of saying the shapes that the ready-made designs are built from. */
import type { Shape, TextShape } from './draw';

export type Point = [number, number];

/** A line of writing, centred unless said otherwise. */
export const say = (x: number, y: number, text: string, size: number, color: string, more: Partial<TextShape> = {}): Shape =>
    ({ kind: 'text', x, y, text, size, color, align: 'center', ...more });

export const box = (x: number, y: number, width: number, height: number, fill: string, radius = 0): Shape =>
    ({ kind: 'rect', x, y, width, height, fill, radius });

export const outline = (x: number, y: number, width: number, height: number, stroke: string, line: number, radius = 0): Shape =>
    ({ kind: 'rect', x, y, width, height, stroke, line, radius });

export const rule = (x1: number, y1: number, x2: number, y2: number, stroke: string, line = 0.2): Shape =>
    ({ kind: 'line', x1, y1, x2, y2, stroke, line });

export const area = (fill: string, ...points: Point[]): Shape => ({ kind: 'polygon', points, fill });

/** Points along an edge from one side to the other, bent by `bend` in the middle. */
export function curve([x1, y1]: Point, [x2, y2]: Point, bend: number): Point[] {
    return Array.from({ length: 25 }, (_, step) => {
        const share = step / 24;

        return [x1 + (x2 - x1) * share, y1 + (y2 - y1) * share + bend * Math.sin(Math.PI * share)];
    });
}
