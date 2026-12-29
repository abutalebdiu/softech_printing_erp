/*
 * Each item on a form as a picture: the page shows that picture and the PDF gets the same one, so what is seen is what
 * is printed, Bangla letters included.
 */
import { canvasBlob } from '../photo/canvas';
import { decodeLocalImage } from '../photo/localImage';
import { releaseCanvas } from '../pdf/reader';
import { clearPaper, type Item } from './items';

/** `width` and `height` are in PDF points. */
export type ItemPicture = { url: string; png: ArrayBuffer; width: number; height: number };
export type Uploaded = { canvas: HTMLCanvasElement; name: string };

const pixelsPerPoint = 300 / 72;

async function finished(canvas: HTMLCanvasElement, width: number, height: number): Promise<ItemPicture> {
    const blob = await canvasBlob(canvas, 'image/png', 1);
    const picture = { url: canvas.toDataURL('image/png'), png: await blob.arrayBuffer(), width, height };
    releaseCanvas(canvas);

    return picture;
}

function contextOf(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas');

    return context;
}

/** A picture's width follows its size (a percentage of the page); a line of writing is as wide as its letters. */
export async function itemPicture(item: Item, pageWidth: number, uploads: Uploaded[]): Promise<ItemPicture | null> {
    const canvas = document.createElement('canvas');
    if (item.kind === 'image') {
        const source = uploads[item.picture ?? -1]?.canvas;
        if (!source) return null;
        canvas.width = source.width;
        canvas.height = source.height;
        contextOf(canvas).drawImage(source, 0, 0);
        const width = pageWidth * item.size / 100;

        return finished(canvas, width, width * source.height / source.width);
    }

    const pixels = item.size * pixelsPerPoint;
    const family = item.kind === 'sign' ? '"Segoe Script", "Brush Script MT", cursive' : getComputedStyle(document.body).fontFamily || 'sans-serif';
    const font = `${item.bold ? 700 : 400} ${pixels}px ${family}`;
    const tall = Math.ceil(pixels * 1.4);
    if (item.kind === 'check') {
        // Drawn, not typed: not every font has the sign.
        canvas.width = tall;
        canvas.height = tall;
        const context = contextOf(canvas);
        context.strokeStyle = item.color;
        context.lineWidth = pixels * (item.bold ? 0.16 : 0.11);
        context.lineCap = 'round';
        context.lineJoin = 'round';
        context.beginPath();
        context.moveTo(tall * 0.18, tall * 0.55);
        context.lineTo(tall * 0.4, tall * 0.78);
        context.lineTo(tall * 0.82, tall * 0.22);
        context.stroke();

        return finished(canvas, tall / pixelsPerPoint, tall / pixelsPerPoint);
    }
    if (!item.text.trim()) return null;
    await document.fonts.load(font, item.text).catch(() => []);
    const measure = contextOf(canvas);
    measure.font = font;
    canvas.width = Math.ceil(measure.measureText(item.text).width + pixels * 0.3);
    canvas.height = tall;
    const context = contextOf(canvas);
    context.font = font;
    context.fillStyle = item.color;
    context.textBaseline = 'middle';
    context.fillText(item.text, pixels * 0.1, tall / 2);

    return finished(canvas, canvas.width / pixelsPerPoint, tall / pixelsPerPoint);
}

/** A photo of a signature or seal with its paper made see-through and cut down to the ink. */
export async function loadInk(file: File): Promise<Uploaded> {
    const bitmap = await decodeLocalImage(file);
    const full = document.createElement('canvas');
    try {
        const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
        full.width = Math.max(1, Math.round(bitmap.width * scale));
        full.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = contextOf(full);
        context.drawImage(bitmap, 0, 0, full.width, full.height);
        const pixels = context.getImageData(0, 0, full.width, full.height);
        const ink = clearPaper(pixels.data, full.width, full.height) ?? { x: 0, y: 0, width: full.width, height: full.height };
        context.putImageData(pixels, 0, 0);
        const canvas = document.createElement('canvas');
        canvas.width = ink.width;
        canvas.height = ink.height;
        contextOf(canvas).drawImage(full, ink.x, ink.y, ink.width, ink.height, 0, 0, ink.width, ink.height);

        return { canvas, name: file.name };
    } finally {
        bitmap.close();
        releaseCanvas(full);
    }
}
