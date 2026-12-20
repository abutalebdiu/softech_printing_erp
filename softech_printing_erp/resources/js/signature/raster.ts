import { canvasBlob } from '../photo/canvas';
import { withDensity } from '../photo/exports';
import type { Dimensions, Point } from '../photo/geometry';
import { decodeLocalImage } from '../photo/localImage';

export type Crop = Point & Dimensions;
export type SignatureFormat = 'image/jpeg' | 'image/png';
export type OutputSettings = Dimensions & { format: SignatureFormat; dpi: number; transparent: boolean; cleanup: boolean; limit: number | null };

export const fullCrop: Crop = { x: 0, y: 0, width: 1, height: 1 };
export const signatureSizes = {
    compact: { width: 300, height: 80 },
    standard: { width: 300, height: 100 },
    large: { width: 600, height: 200 },
};

export function integerIn(raw: string, min: number, max: number): number | null {
    const ascii = raw.trim().replace(/[০-৯]/g, (digit) => String('০১২৩৪৫৬৭৮৯'.indexOf(digit)));
    if (!/^[0-9]{1,4}$/.test(ascii)) return null;
    const number = Number(ascii);
    return number >= min && number <= max ? number : null;
}

export async function loadSignature(file: File): Promise<HTMLCanvasElement> {
    const bitmap = await decodeLocalImage(file);
    try {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('canvas');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

        return canvas;
    } finally {
        bitmap.close();
    }
}

export function releaseSignature(canvas: HTMLCanvasElement | null) {
    if (!canvas) return;
    canvas.width = 0;
    canvas.height = 0;
}

export function fraction(point: number): number {
    return Math.max(0, Math.min(1, point));
}

export function pointOn(rect: DOMRect, x: number, y: number): Point {
    return { x: fraction((x - rect.left) / rect.width), y: fraction((y - rect.top) / rect.height) };
}

export function cropBetween(from: Point, to: Point): Crop {
    return { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), width: Math.abs(from.x - to.x), height: Math.abs(from.y - to.y) };
}

function inkAmount(data: Uint8ClampedArray, index: number): number {
    const light = 0.2126 * data[index] + 0.7152 * data[index + 1] + 0.0722 * data[index + 2];
    return (255 - light) * data[index + 3] / 255;
}

export function inkCrop(canvas: HTMLCanvasElement): Crop | null {
    const { width, height } = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx || !width || !height) return null;
    const { data } = ctx.getImageData(0, 0, width, height);
    let left = width;
    let top = height;
    let right = -1;
    let bottom = -1;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (inkAmount(data, (y * width + x) * 4) > 50) {
                left = Math.min(left, x);
                top = Math.min(top, y);
                right = Math.max(right, x);
                bottom = Math.max(bottom, y);
            }
        }
    }
    if (right < left || bottom < top) return null;
    const margin = Math.max(2, Math.ceil(Math.max(right - left, bottom - top) * 0.025));
    return cropBetween(
        { x: fraction((left - margin) / width), y: fraction((top - margin) / height) },
        { x: fraction((right + margin + 1) / width), y: fraction((bottom + margin + 1) / height) },
    );
}

export function renderSignature(source: HTMLCanvasElement, crop: Crop, options: OutputSettings) {
    const canvas = document.createElement('canvas');
    canvas.width = options.width;
    canvas.height = options.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('canvas');
    const left = Math.floor(crop.x * source.width);
    const top = Math.floor(crop.y * source.height);
    const cropWidth = Math.min(source.width, Math.ceil((crop.x + crop.width) * source.width)) - left;
    const cropHeight = Math.min(source.height, Math.ceil((crop.y + crop.height) * source.height)) - top;
    const scale = Math.min(canvas.width / cropWidth, canvas.height / cropHeight);
    const width = cropWidth * scale;
    const height = cropHeight * scale;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, left, top, cropWidth, cropHeight, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);

    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let inkPixels = 0;
    for (let i = 0; i < image.data.length; i += 4) {
        const ink = inkAmount(image.data, i);
        if (ink > 45) inkPixels++;
        if (options.cleanup) {
            // Keep the stroke shape and map paper brightness to transparency.
            image.data[i] = 0;
            image.data[i + 1] = 0;
            image.data[i + 2] = 0;
            image.data[i + 3] = Math.round(fraction((ink - 22) / 135) * 255);
        }
    }
    if (options.cleanup) ctx.putImageData(image, 0, 0);
    if (options.format === 'image/jpeg' || !options.transparent) {
        ctx.globalCompositeOperation = 'destination-over';
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    return { canvas, lowInk: inkPixels < Math.max(4, canvas.width * canvas.height * 0.0001), enlarged: scale > 1.02 };
}

type Encoded = { blob: Blob; quality: number | null; fits: boolean };

export async function encodeSignature(canvas: HTMLCanvasElement, settings: OutputSettings, signal: AbortSignal): Promise<Encoded> {
    async function encode(quality: number) {
        signal.throwIfAborted();
        const blob = await canvasBlob(canvas, settings.format, quality / 100);
        signal.throwIfAborted();
        const final = await withDensity(blob, settings.dpi);
        signal.throwIfAborted();

        return { blob: final, quality: settings.format === 'image/jpeg' ? quality : null, fits: settings.limit === null || final.size <= settings.limit };
    }

    const highest = await encode(96);
    if (highest.fits || settings.format === 'image/png') return highest;

    const lowest = await encode(2);
    if (!lowest.fits) return lowest;

    let accepted = lowest;
    let low = 2;
    let high = 95;
    while (low < high) {
        const quality = Math.ceil((low + high) / 2);
        const current = await encode(quality);
        if (current.fits) {
            accepted = current;
            low = quality;
        } else {
            high = quality - 1;
        }
    }

    return accepted;
}
