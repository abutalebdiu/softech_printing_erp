import type { Degrees, PDFDocument, PDFImage, PDFPage } from 'pdf-lib';
import { canvasBlob } from '../photo/canvas';

export type WatermarkStrength = 'light' | 'medium' | 'strong';
export type NumberPosition = 'left' | 'center' | 'right';
export type CompressLevel = 'none' | 'medium' | 'strong';

export type FinishOptions = {
    watermark: { text: string; strength: WatermarkStrength } | null;
    numbers: { position: NumberPosition; withTotal: boolean; locale: 'bn' | 'en' } | null;
    compress: CompressLevel;
};

export type FinishResult = { blob: Blob; before: number; after: number; recompressed: number; candidates: number };

const opacity: Record<WatermarkStrength, number> = { light: 0.18, medium: 0.3, strong: 0.45 };
const compression = { medium: { edge: 1600, quality: 0.7 }, strong: { edge: 1100, quality: 0.5 } } as const;
const minimumSaving = 0.9;

export const hasFinishing = (options: FinishOptions) => options.watermark !== null || options.numbers !== null || options.compress !== 'none';

/** Draws text with the page's own font, so Bangla letters and digits come out right, and returns it as a PNG. */
async function textImage(text: string, pixels: number, color: string, weight: 400 | 700): Promise<{ png: Blob; width: number; height: number }> {
    const family = getComputedStyle(document.body).fontFamily || 'sans-serif';
    const font = `${weight} ${pixels}px ${family}`;
    await document.fonts.load(font, text).catch(() => []);
    const canvas = document.createElement('canvas');
    const probe = canvas.getContext('2d');
    if (!probe) throw new Error('canvas');
    probe.font = font;
    const padding = Math.round(pixels * 0.25);
    canvas.width = Math.max(1, Math.ceil(probe.measureText(text).width) + padding * 2);
    canvas.height = Math.ceil(pixels * 1.6);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, padding, canvas.height / 2);
    const png = await canvasBlob(canvas, 'image/png', 1);
    const size = { png, width: canvas.width, height: canvas.height };
    canvas.width = 0;
    canvas.height = 0;

    return size;
}

type Placement = { image: PDFImage; width: number; height: number; centerX: number; bottomY: number; angle: number; opacity: number };

/**
 * Places an image upright on the page as it is displayed, whatever the page rotation is.
 * Coordinates are visual: origin at the bottom-left of the displayed page.
 */
function place(page: PDFPage, rotate: (angle: number) => Degrees, draw: Placement) {
    const { width: pageWidth, height: pageHeight } = page.getSize();
    const box = page.getMediaBox();
    const turn = ((page.getRotation().angle % 360) + 360) % 360;
    const radians = draw.angle * Math.PI / 180;
    // Bottom-left corner of the image after turning it about its own centre.
    const originX = draw.centerX - (draw.width / 2) * Math.cos(radians) + (draw.height / 2) * Math.sin(radians);
    const originY = draw.bottomY + draw.height / 2 - (draw.width / 2) * Math.sin(radians) - (draw.height / 2) * Math.cos(radians);
    const [x, y] = turn === 0 ? [originX, originY]
        : turn === 90 ? [pageWidth - originY, originX]
            : turn === 180 ? [pageWidth - originX, pageHeight - originY]
                : [originY, pageHeight - originX];
    page.drawImage(draw.image, {
        x: box.x + x, y: box.y + y, width: draw.width, height: draw.height, opacity: draw.opacity,
        rotate: rotate(draw.angle + turn),
    });
}

function visualSize(page: PDFPage): { width: number; height: number } {
    const { width, height } = page.getSize();
    const turn = ((page.getRotation().angle % 360) + 360) % 360;

    return turn % 180 === 0 ? { width, height } : { width: height, height: width };
}

async function addWatermark(document_: PDFDocument, watermark: NonNullable<FinishOptions['watermark']>, degrees: (angle: number) => Degrees) {
    const text = await textImage(watermark.text, 160, '#4b5563', 700);
    const image = await document_.embedPng(await text.png.arrayBuffer());
    for (const page of document_.getPages()) {
        const { width: pageWidth, height: pageHeight } = visualSize(page);
        const length = Math.min(Math.hypot(pageWidth, pageHeight) * 0.7, pageWidth * 1.05);
        const width = Math.max(length, Math.min(pageWidth, pageHeight) * 0.35);
        const height = width * text.height / text.width;
        place(page, degrees, {
            image, width, height, centerX: pageWidth / 2, bottomY: pageHeight / 2 - height / 2, angle: 45, opacity: opacity[watermark.strength],
        });
    }
}

async function addNumbers(document_: PDFDocument, options: NonNullable<FinishOptions['numbers']>, degrees: (angle: number) => Degrees) {
    const format = new Intl.NumberFormat(options.locale === 'bn' ? 'bn-BD' : 'en-BD', { useGrouping: false });
    const pages = document_.getPages();
    const cache = new Map<string, { image: PDFImage; ratio: number }>();
    for (const [index, page] of pages.entries()) {
        const label = options.withTotal ? `${format.format(index + 1)} / ${format.format(pages.length)}` : format.format(index + 1);
        let entry = cache.get(label);
        if (!entry) {
            const text = await textImage(label, 64, '#111827', 400);
            entry = { image: await document_.embedPng(await text.png.arrayBuffer()), ratio: text.width / text.height };
            cache.set(label, entry);
        }
        const { width: pageWidth } = visualSize(page);
        const height = 20;
        const width = height * entry.ratio;
        const margin = 28;
        const centerX = options.position === 'left' ? margin + width / 2 : options.position === 'right' ? pageWidth - margin - width / 2 : pageWidth / 2;
        place(page, degrees, { image: entry.image, width, height, centerX, bottomY: 14, angle: 0, opacity: 1 });
    }
}

/** Re-encodes JPEG images inside the document at a lower size. Images in other formats are left alone. */
async function recompress(document_: PDFDocument, level: 'medium' | 'strong'): Promise<{ changed: number; candidates: number }> {
    const { PDFName, PDFRawStream, PDFArray, PDFNumber } = await import('pdf-lib');
    const { edge, quality } = compression[level];
    const name = (value: string) => PDFName.of(value);
    let changed = 0;
    let candidates = 0;

    for (const [reference, object] of document_.context.enumerateIndirectObjects()) {
        if (!(object instanceof PDFRawStream)) continue;
        const dictionary = object.dict;
        if (dictionary.get(name('Subtype')) !== name('Image')) continue;
        const filter = dictionary.get(name('Filter'));
        const isJpeg = filter === name('DCTDecode') || (filter instanceof PDFArray && filter.size() === 1 && filter.get(0) === name('DCTDecode'));
        if (!isJpeg || ['SMask', 'Mask', 'Decode', 'ImageMask'].some((key) => dictionary.has(name(key)))) continue;
        const bits = dictionary.lookup(name('BitsPerComponent'));
        const space = dictionary.lookup(name('ColorSpace'));
        const iccComponents = space instanceof PDFArray && space.get(0) === name('ICCBased')
            ? (space.lookup(1) as { dict?: { lookup: (key: unknown) => unknown } }).dict?.lookup(name('N')) : null;
        const supported = space === name('DeviceRGB') || space === name('DeviceGray')
            || (iccComponents instanceof PDFNumber && [1, 3].includes(iccComponents.asNumber()));
        if (!(bits instanceof PDFNumber) || bits.asNumber() !== 8 || !supported) continue;
        candidates++;

        let bitmap: ImageBitmap;
        try {
            bitmap = await createImageBitmap(new Blob([object.getContents() as BlobPart], { type: 'image/jpeg' }));
        } catch {
            continue;
        }
        const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            bitmap.close();
            continue;
        }
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        const encoded = await canvasBlob(canvas, 'image/jpeg', quality).catch(() => null);
        const { width, height } = canvas;
        canvas.width = 0;
        canvas.height = 0;
        if (!encoded || encoded.size >= object.getContentsSize() * minimumSaving) continue;

        const replacement = document_.context.obj({
            Type: 'XObject', Subtype: 'Image', Width: width, Height: height, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode',
        });
        document_.context.assign(reference, PDFRawStream.of(replacement, new Uint8Array(await encoded.arrayBuffer())));
        changed++;
    }

    return { changed, candidates };
}

export async function finishPdf(source: Blob, options: FinishOptions): Promise<FinishResult> {
    if (!hasFinishing(options)) return { blob: source, before: source.size, after: source.size, recompressed: 0, candidates: 0 };

    const { PDFDocument, degrees } = await import('pdf-lib');
    const turn = (angle: number) => degrees(angle);
    const document_ = await PDFDocument.load(await source.arrayBuffer(), { updateMetadata: false });
    if (options.watermark) await addWatermark(document_, options.watermark, turn);
    if (options.numbers) await addNumbers(document_, options.numbers, turn);
    const result = options.compress === 'none' ? { changed: 0, candidates: 0 } : await recompress(document_, options.compress);
    const bytes = await document_.save({ updateFieldAppearances: false });
    const buffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buffer).set(bytes);

    return { blob: new Blob([buffer], { type: 'application/pdf' }), before: source.size, after: buffer.byteLength, recompressed: result.changed, candidates: result.candidates };
}
