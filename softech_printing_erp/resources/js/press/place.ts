/*
 * The arithmetic of putting a picture or a PDF page onto a PDF sheet. PDF measures from the bottom left, in points, and
 * a page may carry a turn (/Rotate) of quarter circles, clockwise.
 */
import type { Box, Size } from './layout.ts';

export type Turn = 0 | 90 | 180 | 270;
/** As the PDF `cm` operator takes it: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Matrix = [number, number, number, number, number, number];

export function quarter(degrees: number): Turn {
    return ((((Math.round(degrees / 90) * 90) % 360) + 360) % 360) as Turn;
}

/** The size something is seen at after it is turned. */
export function seen(size: Size, turn: Turn): Size {
    return turn === 90 || turn === 270 ? { width: size.height, height: size.width } : { width: size.width, height: size.height };
}

/**
 * Maps something of `natural` size (measured from its bottom left), turned clockwise by `turn`, into `target`: covering
 * it (the edges that stick out are for the caller to clip) or contained within it, centred either way.
 */
export function placement(natural: Size, turn: Turn, target: Box, fit: 'cover' | 'contain'): { matrix: Matrix; drawn: Box } {
    const shown = seen(natural, turn);
    const ratios = [target.width / shown.width, target.height / shown.height];
    const scale = fit === 'cover' ? Math.max(...ratios) : Math.min(...ratios);
    const drawn = {
        width: shown.width * scale, height: shown.height * scale,
        x: target.x + (target.width - shown.width * scale) / 2, y: target.y + (target.height - shown.height * scale) / 2,
    };
    const matrix: Matrix = turn === 0 ? [scale, 0, 0, scale, drawn.x, drawn.y]
        : turn === 90 ? [0, -scale, scale, 0, drawn.x, drawn.y + scale * natural.width]
            : turn === 180 ? [-scale, 0, 0, -scale, drawn.x + scale * natural.width, drawn.y + scale * natural.height]
                : [0, scale, -scale, 0, drawn.x + scale * natural.height, drawn.y];

    return { matrix, drawn };
}

export function apply([a, b, c, d, e, f]: Matrix, x: number, y: number): { x: number; y: number } {
    return { x: a * x + c * y + e, y: b * x + d * y + f };
}

/** `first`, then `second`. */
export function combine(first: Matrix, second: Matrix): Matrix {
    const [a, b, c, d, e, f] = first;
    const [g, h, i, j, k, l] = second;

    return [a * g + b * i, a * h + b * j, c * g + d * i, c * h + d * j, e * g + f * i + k, e * h + f * j + l];
}

/**
 * From a place on a page as it is shown (bottom left origin) to the page's own coordinates, for a page of `natural` size
 * that is shown turned by `turn`.
 */
export function ontoPage(natural: Size, turn: Turn): Matrix {
    return turn === 0 ? [1, 0, 0, 1, 0, 0]
        : turn === 90 ? [0, 1, -1, 0, natural.width, 0]
            : turn === 180 ? [-1, 0, 0, -1, natural.width, natural.height]
                : [0, -1, 1, 0, 0, natural.height];
}

/** The upright rectangle around where a matrix puts the unit square (an image). */
export function bounds(matrix: Matrix): Box {
    const corners = [apply(matrix, 0, 0), apply(matrix, 1, 0), apply(matrix, 0, 1), apply(matrix, 1, 1)];
    const xs = corners.map((corner) => corner.x);
    const ys = corners.map((corner) => corner.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);

    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
