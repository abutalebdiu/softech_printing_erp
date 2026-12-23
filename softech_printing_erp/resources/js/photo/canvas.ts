import { replacePlainBackground, type BackgroundResult } from './background';
import { cropFrame, type Dimensions } from './geometry';

export type Adjustments = {
    rotation: number; zoom: number; panX: number; panY: number;
    brightness: number; contrast: number; background: string; replaceBackground: boolean; tolerance: number;
};

export function renderPhoto(canvas: HTMLCanvasElement, source: ImageBitmap, size: Dimensions, settings: Adjustments): BackgroundResult | null {
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');

    const { width, height } = canvas;
    const frame = cropFrame(source, size, settings.rotation, settings.zoom);
    const adjustTone = settings.brightness !== 100 || settings.contrast !== 100;
    const nativeFilter = typeof ctx.filter === 'string';

    ctx.save();
    ctx.translate(width / 2 + frame.maxX * settings.panX / 100, height / 2 + frame.maxY * settings.panY / 100);
    ctx.rotate(settings.rotation * Math.PI / 180);
    ctx.scale(frame.scale, frame.scale);
    ctx.imageSmoothingQuality = 'high';
    if (adjustTone && nativeFilter) {
        ctx.filter = 'brightness(' + settings.brightness + '%) contrast(' + settings.contrast + '%)';
    }
    ctx.drawImage(source, -source.width / 2, -source.height / 2);
    ctx.restore();

    if (adjustTone && !nativeFilter) {
        const pixels = ctx.getImageData(0, 0, width, height);
        const colors = Uint8ClampedArray.from({ length: 256 }, (_, channel) => {
            const lit = Math.min(255, channel * settings.brightness / 100);
            return (lit - 127.5) * settings.contrast / 100 + 127.5;
        });
        for (let i = 0; i < pixels.data.length; i += 4) {
            pixels.data[i] = colors[pixels.data[i]];
            pixels.data[i + 1] = colors[pixels.data[i + 1]];
            pixels.data[i + 2] = colors[pixels.data[i + 2]];
        }
        ctx.putImageData(pixels, 0, 0);
    }

    const replaced = settings.replaceBackground
        ? replacePlainBackground(ctx, width, height, settings.background, settings.tolerance)
        : null;
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = settings.background;
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';

    return replaced;
}

export function canvasBlob(canvas: HTMLCanvasElement, type: 'image/jpeg' | 'image/png', quality: number): Promise<Blob> {
    return new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
            if (blob?.type === type) resolve(blob);
            else reject(new Error('encoder'));
        }, type, quality);
    });
}
