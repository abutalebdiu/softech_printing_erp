import { encodeSignature, integerIn, loadSignature, releaseSignature, type SignatureFormat } from '../signature/raster';

export { integerIn };
export const loadPhoto = loadSignature;
export const releasePhoto = releaseSignature;

export type Fit = 'fill' | 'contain';
/** `x` and `y` are where the middle of the visible part sits on the photo, from 0 to 1. `zoom` is 1 or more. */
export type View = { fit: Fit; x: number; y: number; zoom: number };
export type PhotoSettings = { width: number; height: number; format: SignatureFormat; dpi: number; limit: number | null };

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** Halves the photo step by step so a large photo shrunk to a small size keeps its detail. */
function drawScaled(ctx: CanvasRenderingContext2D, source: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, dw: number, dh: number, dx = 0, dy = 0) {
    let current: CanvasImageSource = source;
    let left = sx;
    let top = sy;
    let wide = sw;
    let high = sh;
    const steps: HTMLCanvasElement[] = [];
    while (wide / dw > 2 || high / dh > 2) {
        const step = document.createElement('canvas');
        step.width = Math.max(Math.round(dw), Math.ceil(wide / 2));
        step.height = Math.max(Math.round(dh), Math.ceil(high / 2));
        const stepCtx = step.getContext('2d');
        if (!stepCtx) throw new Error('canvas');
        stepCtx.imageSmoothingQuality = 'high';
        stepCtx.drawImage(current, left, top, wide, high, 0, 0, step.width, step.height);
        steps.push(step);
        current = step;
        left = 0;
        top = 0;
        wide = step.width;
        high = step.height;
    }
    ctx.drawImage(current, left, top, wide, high, dx, dy, dw, dh);
    for (const step of steps) {
        step.width = 0;
        step.height = 0;
    }
}

export function renderPhoto(source: HTMLCanvasElement, size: { width: number; height: number }, view: View) {
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('canvas');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';

    if (view.fit === 'contain') {
        const scale = Math.min(size.width / source.width, size.height / source.height);
        const wide = Math.max(1, Math.round(source.width * scale));
        const high = Math.max(1, Math.round(source.height * scale));
        drawScaled(ctx, source, 0, 0, source.width, source.height, wide, high, Math.round((size.width - wide) / 2), Math.round((size.height - high) / 2));

        return { canvas, enlarged: scale > 1.02 };
    }

    const scale = Math.max(size.width / source.width, size.height / source.height) * Math.max(1, view.zoom);
    const visibleWidth = size.width / scale;
    const visibleHeight = size.height / scale;
    const left = clamp(view.x * source.width - visibleWidth / 2, 0, source.width - visibleWidth);
    const top = clamp(view.y * source.height - visibleHeight / 2, 0, source.height - visibleHeight);
    drawScaled(ctx, source, left, top, visibleWidth, visibleHeight, size.width, size.height);

    return { canvas, enlarged: scale > 1.02 };
}

export function encodePhoto(canvas: HTMLCanvasElement, settings: PhotoSettings, signal: AbortSignal) {
    return encodeSignature(canvas, { ...settings, transparent: false, cleanup: false }, signal);
}
