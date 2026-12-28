/** The downloads that draw the listed pages: page pictures (FR-06-07) and the blacked-out PDF (FR-06-15). */
import { canvasBlob } from '../photo/canvas';
import { exportPdf, type PageEntry } from './pages';
import { PICTURE_BYTES, pictureDpi, pictureName, type PictureFormat, type PictureQuality } from './pictures';
import { createReader, releaseCanvas, type DrawnPage, type PdfReader } from './reader';
import { boxPixels, picturePdf, turnedBox, type Box, type PagePicture } from './redact';

/** The black boxes of each listed page, by the page's id. */
export type Boxes = Record<number, Box[]>;

/** 200 dots an inch keeps small print readable; 9 million pixels is an A4 page with room to spare. */
const REDACTED = { dpi: 200, pixels: 9_000_000, quality: 0.9 };

/** A listed page is drawn from its own PDF. A picture is drawn as the A4 page it would be downloaded as. */
export async function drawEntry(reader: PdfReader, entry: PageEntry, boxes: Box[], dpi: number, maxPixels?: number): Promise<DrawnPage> {
    const page = entry.kind === 'pdf'
        ? await reader.draw(entry.source.file, entry.index, entry.rotation, dpi, maxPixels)
        : await reader.draw(await exportPdf([{ ...entry, rotation: 0 }]), 0, entry.rotation, dpi, maxPixels);
    if (!boxes.length) return page;

    // The boxes are painted on a new canvas: whatever state the drawing left behind cannot clip or shift them.
    const covered = document.createElement('canvas');
    covered.width = page.canvas.width;
    covered.height = page.canvas.height;
    const ctx = covered.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.drawImage(page.canvas, 0, 0);
    ctx.fillStyle = '#000';
    for (const box of boxes) {
        const { x, y, width, height } = boxPixels(turnedBox(box, entry.rotation), covered.width, covered.height);
        ctx.fillRect(x, y, width, height);
    }
    releaseCanvas(page.canvas);

    return { ...page, canvas: covered };
}

async function eachDrawn(
    entries: PageEntry[], boxes: Boxes, dpi: number, maxPixels: number | undefined,
    progress: (page: number) => void, cancelled: () => boolean, use: (page: DrawnPage, at: number) => Promise<boolean>,
): Promise<boolean> {
    const reader = await createReader();
    try {
        for (const [at, entry] of entries.entries()) {
            if (cancelled()) return false;
            progress(at + 1);
            const page = await drawEntry(reader, entry, boxes[entry.id] ?? [], dpi, maxPixels);
            try {
                if (!await use(page, at)) return false;
            } finally {
                releaseCanvas(page.canvas);
            }
        }

        return !cancelled();
    } finally {
        await reader.close();
    }
}

/**
 * One blacked-out PDF for each group of pages, all drawn with one reader. Every page of every file is a picture, also
 * those without a box. `progress` counts the pages of all the groups together. Returns null if stopped.
 */
export async function redactedPdfs(groups: PageEntry[][], boxes: Boxes, progress: (page: number) => void, cancelled: () => boolean): Promise<Blob[] | null> {
    const pages: PagePicture[] = [];
    const complete = await eachDrawn(groups.flat(), boxes, REDACTED.dpi, REDACTED.pixels, progress, cancelled, async (page) => {
        const jpeg = await canvasBlob(page.canvas, 'image/jpeg', REDACTED.quality);
        pages.push({ width: page.width, height: page.height, jpeg: new Uint8Array(await jpeg.arrayBuffer()) });

        return true;
    });
    if (!complete) return null;

    const files: Blob[] = [];
    let from = 0;
    for (const group of groups) {
        files.push(new Blob([await picturePdf(pages.slice(from, from + group.length))], { type: 'application/pdf' }));
        from += group.length;
    }

    return files;
}

export type Pictures = { files: { name: string; data: Uint8Array<ArrayBuffer> }[]; reduced: number };

/** One picture for each listed page, with its black boxes. Returns null if stopped. */
export async function pagePictures(
    entries: PageEntry[], boxes: Boxes, format: PictureFormat, quality: PictureQuality,
    progress: (page: number) => void, cancelled: () => boolean,
): Promise<Pictures | 'tooLarge' | null> {
    const result: Pictures = { files: [], reduced: 0 };
    let bytes = 0;
    let tooLarge = false;
    const complete = await eachDrawn(entries, boxes, pictureDpi[quality], undefined, progress, cancelled, async (page, at) => {
        const picture = await canvasBlob(page.canvas, format === 'png' ? 'image/png' : 'image/jpeg', 0.92);
        bytes += picture.size;
        if (bytes > PICTURE_BYTES) {
            tooLarge = true;
            return false;
        }
        if (page.reduced) result.reduced++;
        result.files.push({ name: pictureName(at + 1, format), data: new Uint8Array(await picture.arrayBuffer()) });

        return true;
    });

    return tooLarge ? 'tooLarge' : complete ? result : null;
}
