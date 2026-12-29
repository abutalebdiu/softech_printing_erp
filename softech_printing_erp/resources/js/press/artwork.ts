/*
 * The customer's file (a PDF or a picture) as something to be placed on printing sheets, and the placing itself.
 * A PDF page stays as it is, sharp at any size; a picture is turned upright first. Nothing leaves the browser.
 */
import type { PDFDocument, PDFEmbeddedPage, PDFImage, PDFPage } from 'pdf-lib';
import { openPdf, PdfInputError, pdfLimits } from '../pdf/pages';
import { createReader, releaseCanvas, type PdfReader } from '../pdf/reader';
import { canvasBlob } from '../photo/canvas';
import { decodeLocalImage } from '../photo/localImage';
import { millimetrePoints, type Box, type Size } from './layout';
import { placement, quarter, type Turn } from './place';

export type PdfPageSize = Size & { turn: Turn };
export type Artwork = { name: string; preview: string[] } & (
    | { kind: 'pdf'; document: PDFDocument; pages: PdfPageSize[] }
    | { kind: 'image'; bytes: ArrayBuffer; type: 'image/jpeg' | 'image/png'; pixels: Size }
);

const previewDpi = 40;
const previewLimit = 40;

export function pageCount(artwork: Artwork): number {
    return artwork.kind === 'pdf' ? artwork.pages.length : 1;
}

/** The size a page is seen at, in millimetres for a PDF page and in pixels for a picture. */
export function artworkSize(artwork: Artwork, index: number): Size {
    if (artwork.kind === 'image') return artwork.pixels;
    const page = artwork.pages[index % artwork.pages.length];

    return page.turn % 180 === 0 ? { width: page.width, height: page.height } : { width: page.height, height: page.width };
}

async function loadPicture(file: File): Promise<Artwork> {
    const bitmap = await decodeLocalImage(file);
    const canvas = document.createElement('canvas');
    try {
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('canvas');
        context.drawImage(bitmap, 0, 0);
        // A PNG stays one, for its sharp edges and see-through parts; everything else becomes a fine JPEG.
        const type = file.type === 'image/png' ? 'image/png' as const : 'image/jpeg' as const;
        const encoded = await canvasBlob(canvas, type, 0.95);
        const small = document.createElement('canvas');
        const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
        small.width = Math.max(1, Math.round(bitmap.width * scale));
        small.height = Math.max(1, Math.round(bitmap.height * scale));
        small.getContext('2d')?.drawImage(canvas, 0, 0, small.width, small.height);
        const preview = small.toDataURL(type, 0.85);
        releaseCanvas(small);

        return { kind: 'image', name: file.name, bytes: await encoded.arrayBuffer(), type, pixels: { width: bitmap.width, height: bitmap.height }, preview: [preview] };
    } finally {
        bitmap.close();
        releaseCanvas(canvas);
    }
}

async function thumbnails(file: File, count: number): Promise<string[]> {
    let reader: PdfReader | null = null;
    try {
        reader = await createReader();
        const pictures: string[] = [];
        for (let index = 0; index < Math.min(count, previewLimit); index++) {
            const drawn = await reader.draw(file, index, 0, previewDpi);
            pictures.push(drawn.canvas.toDataURL('image/jpeg', 0.8));
            releaseCanvas(drawn.canvas);
        }

        return pictures;
    } finally {
        await reader?.close();
    }
}

/** Throws a `PdfInputError` or a `LocalImageError` naming what is wrong with the file. */
export async function loadArtwork(file: File, pdfAllowed = true): Promise<Artwork> {
    const head = await file.slice(0, 1024).text();
    if (!head.includes('%PDF-')) return loadPicture(file);
    if (!pdfAllowed) throw new PdfInputError('badType');

    const source = await openPdf(file);
    const found = source.getPages();
    if (!found.length) throw new PdfInputError('invalidPdf');
    if (found.length > pdfLimits.pages) throw new PdfInputError('pageLimit');
    const pages = found.map((page) => {
        const box = page.getCropBox();

        return { width: box.width / millimetrePoints, height: box.height / millimetrePoints, turn: quarter(page.getRotation().angle) };
    });

    return { kind: 'pdf', name: file.name, document: source, pages, preview: await thumbnails(file, pages.length) };
}

export type Placing = {
    /** Where on the sheet, in millimetres from its top left. */
    box: Box;
    fit: 'cover' | 'contain';
    /** Nothing is drawn outside this; the box itself when it is not given. */
    clip?: Box;
    /** Quarter turns on top of the page's own. */
    turn?: Turn;
};

/** A new PDF that artwork can be placed into, each source page embedded once however often it is used. */
export async function sheetWriter() {
    const lib = await import('pdf-lib');
    const output = await lib.PDFDocument.create();
    const pictures = new Map<Artwork, Promise<PDFImage>>();
    const sources = new Map<string, Promise<PDFEmbeddedPage | null>>();
    let serial = 0;
    const ids = new Map<Artwork, number>();
    const idOf = (artwork: Artwork) => {
        let id = ids.get(artwork);
        if (id === undefined) {
            id = serial++;
            ids.set(artwork, id);
        }

        return id;
    };

    function embeddedPicture(artwork: Artwork & { kind: 'image' }): Promise<PDFImage> {
        let made = pictures.get(artwork);
        if (!made) {
            made = artwork.type === 'image/png' ? output.embedPng(artwork.bytes) : output.embedJpg(artwork.bytes);
            pictures.set(artwork, made);
        }

        return made;
    }

    /** Null for a page with nothing on it, which pdf-lib cannot embed. */
    function embeddedPage(artwork: Artwork & { kind: 'pdf' }, index: number): Promise<PDFEmbeddedPage | null> {
        const key = idOf(artwork) + ':' + index;
        let made = sources.get(key);
        if (!made) {
            const page = artwork.document.getPage(index);
            const box = page.getCropBox();
            made = page.node.Contents() === undefined
                ? Promise.resolve(null)
                : output.embedPage(page, { left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height });
            sources.set(key, made);
        }

        return made;
    }

    const point = (mm: number) => mm * millimetrePoints;

    async function place(page: PDFPage, sheetHeight: number, artwork: Artwork, index: number, placing: Placing) {
        const box = (from: Box) => ({ x: point(from.x), y: point(sheetHeight - from.y - from.height), width: point(from.width), height: point(from.height) });
        const extra = placing.turn ?? 0;
        let name;
        let natural: Size;
        let turn: Turn;
        if (artwork.kind === 'image') {
            const image = await embeddedPicture(artwork);
            name = page.node.newXObject('Im', image.ref);
            natural = artwork.pixels;
            turn = extra;
        } else {
            const at = index % artwork.pages.length;
            const source = await embeddedPage(artwork, at);
            if (!source) return;
            name = page.node.newXObject('Fm', source.ref);
            natural = { width: source.width, height: source.height };
            turn = quarter(artwork.pages[at].turn + extra);
        }
        const { matrix } = placement(natural, turn, box(placing.box), placing.fit);
        // A picture's own space is one unit across and down.
        const [a, b, c, d, e, f] = matrix;
        const full = artwork.kind === 'image' ? [a * natural.width, b * natural.width, c * natural.height, d * natural.height, e, f] as const : matrix;
        const clip = box(placing.clip ?? placing.box);
        page.pushOperators(
            lib.pushGraphicsState(),
            lib.rectangle(clip.x, clip.y, clip.width, clip.height),
            lib.clip(),
            lib.endPath(),
            lib.concatTransformationMatrix(...full),
            lib.drawObject(name),
            lib.popGraphicsState(),
        );
    }

    return {
        lib,
        document: output,
        addPage: (size: Size) => output.addPage([point(size.width), point(size.height)]),
        place,
        /** Thin black lines, such as cut marks, in millimetres from the sheet's top left. */
        lines(page: PDFPage, sheetHeight: number, lines: { from: { x: number; y: number }; to: { x: number; y: number } }[], thickness = 0.12, dash?: number[]) {
            for (const { from, to } of lines) {
                page.drawLine({
                    start: { x: point(from.x), y: point(sheetHeight - from.y) }, end: { x: point(to.x), y: point(sheetHeight - to.y) },
                    thickness: point(thickness), color: lib.rgb(0, 0, 0), dashArray: dash?.map(point),
                });
            }
        },
        async blob(): Promise<Blob> {
            const bytes = await output.save();
            const buffer = new ArrayBuffer(bytes.byteLength);
            new Uint8Array(buffer).set(bytes);

            return new Blob([buffer], { type: 'application/pdf' });
        },
    };
}
