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

export function renderCard(canvas: HTMLCanvasElement, source: ImageData, size: Dimensions, edits: CardEdits, grayscale: boolean) {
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
            if (grayscale) {
                const light = 0.2126 * output.data[target] + 0.7152 * output.data[target + 1] + 0.0722 * output.data[target + 2];
                output.data.fill(Math.round(light), target, target + 3);
            }
            output.data[target + 3] = 255;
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
