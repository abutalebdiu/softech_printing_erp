import { decodeLocalImage } from '../photo/localImage';
import type { Dimensions } from '../photo/geometry';
import { validCorners, type Quad } from './layout';

export type CardImage = { original: HTMLCanvasElement; samples: ImageData };
export type Mask = { x: number; y: number; width: number; height: number };
export type CardEdits = { corners: Quad; rotation: number; masks: Mask[] };

export async function loadCard(file: File): Promise<CardImage> {
    const bitmap = await decodeLocalImage(file);
    try {
        const original = document.createElement('canvas');
        const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
        original.width = Math.max(1, Math.round(bitmap.width * scale));
        original.height = Math.max(1, Math.round(bitmap.height * scale));
        const ctx = original.getContext('2d', { alpha: false, willReadFrequently: true });
        if (!ctx) throw new Error('canvas');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, original.width, original.height);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, 0, 0, original.width, original.height);

        return { original, samples: ctx.getImageData(0, 0, original.width, original.height) };
    } finally {
        bitmap.close();
    }
}

export function releaseCard(image: CardImage | null) {
    if (!image) return;
    image.original.width = 0;
    image.original.height = 0;
    image.samples.data.fill(0);
}

// Maps the unit output rectangle to the four corners of the photographed card.
function perspective([tl, tr, br, bl]: Quad) {
    const dx1 = tr.x - br.x;
    const dx2 = bl.x - br.x;
    const dy1 = tr.y - br.y;
    const dy2 = bl.y - br.y;
    const sx = tl.x - tr.x + br.x - bl.x;
    const sy = tl.y - tr.y + br.y - bl.y;
    const determinant = dx1 * dy2 - dx2 * dy1;
    const g = (sx * dy2 - dx2 * sy) / determinant;
    const h = (dx1 * sy - sx * dy1) / determinant;

    return {
        a: tr.x - tl.x + g * tr.x, b: bl.x - tl.x + h * bl.x, c: tl.x,
        d: tr.y - tl.y + g * tr.y, e: bl.y - tl.y + h * bl.y, f: tl.y, g, h,
    };
}

/**
 * Evens out uneven light across a straightened card. The light level is the brightest value within a wide
 * window (about 60% of the short side), smoothed, and each pixel is brightened by the ratio between the
 * brightest area and its own level, up to 1.8 times. Dark areas that are smaller than the window, such as
 * the portrait, keep their relative tone.
 */
export function evenOutLight(image: ImageData) {
    const { width, height, data } = image;
    const cell = Math.max(2, Math.round(Math.max(width, height) / 64));
    const columns = Math.ceil(width / cell);
    const rows = Math.ceil(height / cell);
    const level = new Float32Array(columns * rows);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const at = (y * width + x) * 4;
            const light = 0.2126 * data[at] + 0.7152 * data[at + 1] + 0.0722 * data[at + 2];
            const index = Math.floor(y / cell) * columns + Math.floor(x / cell);
            if (light > level[index]) level[index] = light;
        }
    }
    const reach = Math.max(1, Math.round(Math.min(width, height) * 0.3 / cell));
    const widen = (input: Float32Array, across: boolean): Float32Array => {
        const output = new Float32Array(input.length);
        for (let row = 0; row < rows; row++) {
            for (let column = 0; column < columns; column++) {
                let best = 0;
                for (let offset = -reach; offset <= reach; offset++) {
                    const x = across ? Math.min(columns - 1, Math.max(0, column + offset)) : column;
                    const y = across ? row : Math.min(rows - 1, Math.max(0, row + offset));
                    best = Math.max(best, input[y * columns + x]);
                }
                output[row * columns + column] = best;
            }
        }
        return output;
    };
    let field = widen(widen(level, true), false);
    for (let pass = 0; pass < 2; pass++) {
        const smooth = new Float32Array(field.length);
        for (let row = 0; row < rows; row++) {
            for (let column = 0; column < columns; column++) {
                let sum = 0;
                let count = 0;
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        const x = column + dx;
                        const y = row + dy;
                        if (x < 0 || y < 0 || x >= columns || y >= rows) continue;
                        sum += field[y * columns + x];
                        count++;
                    }
                }
                smooth[row * columns + column] = sum / count;
            }
        }
        field = smooth;
    }
    const target = Math.max(...field);
    if (target < 60) return;

    for (let y = 0; y < height; y++) {
        const vertical = Math.max(0, Math.min(rows - 1, y / cell - 0.5));
        const top = Math.floor(vertical);
        const bottom = Math.min(rows - 1, top + 1);
        for (let x = 0; x < width; x++) {
            const horizontal = Math.max(0, Math.min(columns - 1, x / cell - 0.5));
            const left = Math.floor(horizontal);
            const right = Math.min(columns - 1, left + 1);
            const dx = horizontal - left;
            const dy = vertical - top;
            const above = field[top * columns + left] * (1 - dx) + field[top * columns + right] * dx;
            const below = field[bottom * columns + left] * (1 - dx) + field[bottom * columns + right] * dx;
            const gain = Math.max(1, Math.min(1.8, target / Math.max(60, above * (1 - dy) + below * dy)));
            if (gain === 1) continue;
            const at = (y * width + x) * 4;
            data[at] = Math.min(255, data[at] * gain);
            data[at + 1] = Math.min(255, data[at + 1] * gain);
            data[at + 2] = Math.min(255, data[at + 2] * gain);
        }
    }
}

export function renderCard(canvas: HTMLCanvasElement, source: ImageData, size: Dimensions, edits: CardEdits, grayscale: boolean, shadows = false) {
    if (!validCorners(edits.corners)) throw new Error('corners');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('canvas');
    const output = ctx.createImageData(size.width, size.height);
    const corners = edits.corners.map((_, index) => edits.corners[(index - edits.rotation + 4) % 4]) as Quad;
    const { a, b, c, d, e, f, g, h } = perspective(corners);
    const { width, height, data } = source;

    for (let row = 0; row < size.height; row++) {
        const v = (row + 0.5) / size.height;
        for (let col = 0; col < size.width; col++) {
            const u = (col + 0.5) / size.width;
            const divisor = g * u + h * v + 1;
            const sx = Math.max(0, Math.min(width - 1, (a * u + b * v + c) / divisor * width - 0.5));
            const sy = Math.max(0, Math.min(height - 1, (d * u + e * v + f) / divisor * height - 0.5));
            const left = Math.floor(sx);
            const top = Math.floor(sy);
            const right = Math.min(width - 1, left + 1);
            const bottom = Math.min(height - 1, top + 1);
            const topLeft = (top * width + left) * 4;
            const topRight = (top * width + right) * 4;
            const bottomLeft = (bottom * width + left) * 4;
            const bottomRight = (bottom * width + right) * 4;
            const horizontal = sx - left;
            const vertical = sy - top;
            const target = (row * size.width + col) * 4;

            for (let channel = 0; channel < 3; channel++) {
                const above = data[topLeft + channel] * (1 - horizontal) + data[topRight + channel] * horizontal;
                const below = data[bottomLeft + channel] * (1 - horizontal) + data[bottomRight + channel] * horizontal;
                output.data[target + channel] = above * (1 - vertical) + below * vertical;
            }
            output.data[target + 3] = 255;
        }
    }
    if (shadows) evenOutLight(output);
    if (grayscale) {
        for (let target = 0; target < output.data.length; target += 4) {
            const light = 0.2126 * output.data[target] + 0.7152 * output.data[target + 1] + 0.0722 * output.data[target + 2];
            output.data.fill(Math.round(light), target, target + 3);
        }
    }
    ctx.putImageData(output, 0, 0);
    ctx.fillStyle = '#000';
    for (const mask of edits.masks) {
        const x = Math.floor(mask.x * size.width);
        const y = Math.floor(mask.y * size.height);
        ctx.fillRect(x, y, Math.ceil((mask.x + mask.width) * size.width) - x, Math.ceil((mask.y + mask.height) * size.height) - y);
    }
}
