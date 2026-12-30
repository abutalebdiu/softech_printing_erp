/* Moving and sizing a design drawn for one size onto another. */
import type { Shape } from './draw';

export function stretched(shapes: Shape[], from: { width: number; height: number }, to: { width: number; height: number }): Shape[] {
    const across = to.width / from.width;
    const down = to.height / from.height;
    // Letters and corners keep their shape, so they follow the smaller of the two.
    const letters = Math.min(across, down);
    if (across === 1 && down === 1) return shapes;

    return shapes.map((shape) => {
        if (shape.kind === 'text') {
            return { ...shape, x: shape.x * across, y: shape.y * down, size: shape.size * letters, max: shape.max === undefined ? undefined : shape.max * across };
        }
        if (shape.kind === 'line') {
            return { ...shape, x1: shape.x1 * across, y1: shape.y1 * down, x2: shape.x2 * across, y2: shape.y2 * down, line: shape.line * letters };
        }
        if (shape.kind === 'polygon') {
            return { ...shape, points: shape.points.map(([x, y]): [number, number] => [x * across, y * down]) };
        }
        const box = { ...shape, x: shape.x * across, y: shape.y * down, width: shape.width * across, height: shape.height * down };
        if (box.radius) {
            box.radius *= letters;
        }

        return box.kind === 'rect' ? { ...box, line: box.line && box.line * letters } : box;
    });
}
