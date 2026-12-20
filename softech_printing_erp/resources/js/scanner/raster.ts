import { decodeLocalImage } from '../photo/localImage';
import type { ImageBox } from '../photo/exports';

export type ScanEdits = {
    crop: ImageBox; rotation: number; deskew: number; contrast: number; grayscale: boolean; shadows: boolean;
};

export const fullPage: ImageBox = { x: 0, y: 0, width: 1, height: 1 };
export const scanDefaults: ScanEdits = { crop: fullPage, rotation: 0, deskew: 0, contrast: 100, grayscale: false, shadows: false };

export async function loadScan(input: File | HTMLCanvasElement): Promise<HTMLCanvasElement> {
    const bitmap = await decodeLocalImage(input);
    try {
        return boundedCopy(bitmap, 2000);
    } finally {
        bitmap.close();
    }
}

export function disposeScan(canvas: HTMLCanvasElement) {
    canvas.width = 0;
    canvas.height = 0;
}

function boundedCopy(source: HTMLCanvasElement | ImageBitmap, edge: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, edge / Math.max(source.width, source.height));
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const ctx = whiteCanvas(canvas);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
}

function whiteCanvas(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    if (!ctx) throw new Error('canvas');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    return ctx;
}

function luminance(data: Uint8ClampedArray, offset: number): number {
    return 0.2126 * data[offset] + 0.7152 * data[offset + 1] + 0.0722 * data[offset + 2];
}

export function suggestScanCrop(source: HTMLCanvasElement): ImageBox | null {
    const sample = boundedCopy(source, 280);
    const { width, height } = sample;
    const data = sample.getContext('2d')!.getImageData(0, 0, width, height).data;
    disposeScan(sample);
    const at = (x: number, y: number) => luminance(data, (y * width + x) * 4);
    const perimeter: number[] = [];
    for (let x = 0; x < width; x += 2) perimeter.push(at(x, 0), at(x, height - 1));
    for (let y = 1; y < height - 1; y += 2) perimeter.push(at(0, y), at(width - 1, y));
    perimeter.sort((a, b) => a - b);
    const background = perimeter[Math.floor(perimeter.length / 2)];
    const threshold = Math.max(140, background + 42);
    if (threshold >= 240) return null;

    const columns = new Uint16Array(width);
    const rows = new Uint16Array(height);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (at(x, y) > threshold) {
                columns[x]++;
                rows[y]++;
            }
        }
    }
    const xMinimum = Math.max(4, height * 0.22);
    const yMinimum = Math.max(4, width * 0.22);
    const left = columns.findIndex((count) => count >= xMinimum);
    const top = rows.findIndex((count) => count >= yMinimum);
    const right = columns.reduce((last, count, index) => count >= xMinimum ? index : last, -1);
    const bottom = rows.reduce((last, count, index) => count >= yMinimum ? index : last, -1);
    if (left < 0 || top < 0 || right - left < width * 0.36 || bottom - top < height * 0.36) return null;

    // Keep a small safety border around the bright paper candidate.
    const x = Math.max(0, left - 3);
    const y = Math.max(0, top - 3);
    const endX = Math.min(width, right + 4);
    const endY = Math.min(height, bottom + 4);
    if (x === 0 && y === 0 && endX === width && endY === height) return null;
    return { x: x / width, y: y / height, width: (endX - x) / width, height: (endY - y) / height };
}

function paperLevels(data: ImageData, tile: number) {
    const cols = Math.ceil(data.width / tile);
    const rows = Math.ceil(data.height / tile);
    const levels = new Float32Array(cols * rows);
    for (let y = 0; y < data.height; y += 2) {
        for (let x = 0; x < data.width; x += 2) {
            const index = Math.floor(y / tile) * cols + Math.floor(x / tile);
            levels[index] = Math.max(levels[index], luminance(data.data, (y * data.width + x) * 4));
        }
    }
    return { cols, rows, levels };
}

function removeShadows(image: ImageData) {
    const tile = Math.max(10, Math.round(Math.min(image.width, image.height) / 12));
    const { cols, rows, levels } = paperLevels(image, tile);
    for (let y = 0; y < image.height; y++) {
        const vertical = Math.max(0, Math.min(rows - 1, y / tile - 0.5));
        const top = Math.floor(vertical);
        const bottom = Math.min(rows - 1, top + 1);
        for (let x = 0; x < image.width; x++) {
            const horizontal = Math.max(0, Math.min(cols - 1, x / tile - 0.5));
            const left = Math.floor(horizontal);
            const right = Math.min(cols - 1, left + 1);
            const dx = horizontal - left;
            const dy = vertical - top;
            const a = levels[top * cols + left] * (1 - dx) + levels[top * cols + right] * dx;
            const b = levels[bottom * cols + left] * (1 - dx) + levels[bottom * cols + right] * dx;
            const white = Math.max(105, a * (1 - dy) + b * dy);
            const at = (y * image.width + x) * 4;
            for (let channel = 0; channel < 3; channel++) {
                image.data[at + channel] *= 255 / white;
            }
        }
    }
}

export function renderScan(canvas: HTMLCanvasElement, source: HTMLCanvasElement, edits: ScanEdits, edge: number) {
    const left = Math.floor(edits.crop.x * source.width);
    const top = Math.floor(edits.crop.y * source.height);
    const width = Math.min(source.width - left, Math.ceil(edits.crop.width * source.width));
    const height = Math.min(source.height - top, Math.ceil(edits.crop.height * source.height));
    const angle = (edits.rotation + edits.deskew) * Math.PI / 180;
    const cos = Math.abs(Math.cos(angle));
    const sin = Math.abs(Math.sin(angle));
    const rotatedWidth = width * cos + height * sin;
    const rotatedHeight = width * sin + height * cos;
    const scale = Math.min(1, edge / Math.max(rotatedWidth, rotatedHeight));
    canvas.width = Math.max(1, Math.ceil(rotatedWidth * scale - 1e-8));
    canvas.height = Math.max(1, Math.ceil(rotatedHeight * scale - 1e-8));
    const ctx = whiteCanvas(canvas);
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(angle);
    ctx.drawImage(source, left, top, width, height, -width * scale / 2, -height * scale / 2, width * scale, height * scale);
    ctx.restore();
    if (!edits.grayscale && !edits.shadows && edits.contrast === 100) return;

    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const { data } = image;
    if (edits.shadows) removeShadows(image);
    for (let index = 0; index < data.length; index += 4) {
        const light = edits.grayscale ? luminance(data, index) : null;
        for (let channel = 0; channel < 3; channel++) {
            data[index + channel] = ((light ?? data[index + channel]) - 128) * edits.contrast / 100 + 128;
        }
    }
    ctx.putImageData(image, 0, 0);
}

export function appearsBlank(source: HTMLCanvasElement, edits: ScanEdits): boolean {
    const sample = document.createElement('canvas');
    renderScan(sample, source, edits, 220);
    const data = sample.getContext('2d')!.getImageData(0, 0, sample.width, sample.height).data;
    const pixels = sample.width * sample.height;
    disposeScan(sample);
    let dark = 0;
    let light = 0;
    for (let index = 0; index < data.length; index += 4) {
        const value = luminance(data, index);
        if (value < 197) dark++;
        light += value;
    }
    return dark / pixels < 0.0015 && light / pixels > 238;
}
