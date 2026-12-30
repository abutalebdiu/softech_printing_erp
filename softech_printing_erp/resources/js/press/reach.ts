/* For the tests: how far a shape reaches. */
import type { Shape } from './draw';

export function reach(shape: Shape): [number, number][] {
    if (shape.kind === 'polygon') return shape.points;
    if (shape.kind === 'line') return [[shape.x1, shape.y1], [shape.x2, shape.y2]];
    if (shape.kind === 'text') return [[shape.x, shape.y]];

    return [[shape.x, shape.y], [shape.x + shape.width, shape.y + shape.height]];
}
