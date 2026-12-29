import type { PDFDocument, PDFPage } from 'pdf-lib';
import { canvasBlob } from '../photo/canvas';
import { imageDocumentPdf } from '../photo/exports';
import { papers, type Dimensions } from '../photo/geometry';
import { disposeScan, loadScan } from '../scanner/raster';
import { withoutOtherPages } from './keptPages';

export const pdfLimits = { pages: 100, images: 20, pdfBytes: 40 * 1024 * 1024 };

type Entry = { id: number; name: string; rotation: number; included: boolean };
type ImageEntry = Entry & { kind: 'image'; size: Dimensions; jpeg: ArrayBuffer; thumbnail: Blob };
type PdfSource = { document: PDFDocument; bytes: number; file: File };
type PdfEntry = Entry & { kind: 'pdf'; source: PdfSource; index: number; originalRotation: number };

export type PageEntry = ImageEntry | PdfEntry;
export type PdfIssue = 'badType' | 'tooLarge' | 'invalidImage' | 'invalidPdf' | 'encrypted' | 'pageLimit' | 'imageLimit' | 'pdfLimit';

export class PdfInputError extends Error {
    constructor(public readonly code: PdfIssue) {
        super(code);
    }
}

export async function loadImageEntry(file: File, id: number): Promise<ImageEntry> {
    const canvas = await loadScan(file);
    try {
        const size = { width: canvas.width, height: canvas.height };
        const thumbnail = await canvasBlob(canvas, 'image/jpeg', 0.93);
        return { id, kind: 'image', name: file.name, size, rotation: 0, included: true, jpeg: await thumbnail.arrayBuffer(), thumbnail };
    } finally {
        disposeScan(canvas);
    }
}

/** A PDF file opened with pdf-lib, or a `PdfInputError` naming why it cannot be. */
export async function openPdf(file: File): Promise<PDFDocument> {
    if (file.size > pdfLimits.pdfBytes) throw new PdfInputError('pdfLimit');
    const header = await file.slice(0, 1024).text();
    if (!header.includes('%PDF-')) throw new PdfInputError('invalidPdf');

    const { PDFDocument } = await import('pdf-lib');
    try {
        return await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false, throwOnInvalidObject: true });
    } catch (error) {
        // pdf-lib 1.17.1 exposes its encryption error as a plain Error.
        const encrypted = error instanceof Error && error.message.startsWith('Input document to `PDFDocument.load` is encrypted.');
        throw new PdfInputError(encrypted ? 'encrypted' : 'invalidPdf');
    }
}

export async function loadPdfEntries(file: File, firstId: number, availablePages: number): Promise<PdfEntry[]> {
    const document = await openPdf(file);
    const count = document.getPageCount();
    if (!count) throw new PdfInputError('invalidPdf');
    if (count > availablePages) throw new PdfInputError('pageLimit');

    const source = { document, bytes: file.size, file };
    return document.getPages().map((page, index) => ({
        id: firstId + index, kind: 'pdf', name: file.name, rotation: 0, included: true,
        originalRotation: page.getRotation().angle, source, index,
    }));
}

function imagePdf(entries: ImageEntry[]): Blob {
    const paper = papers.a4;
    const margin = 10;
    return imageDocumentPdf(entries.map(({ jpeg, size, rotation }) => {
        const scale = Math.min((paper.width - 2 * margin) / size.width, (paper.height - 2 * margin) / size.height);
        const width = size.width * scale;
        const height = size.height * scale;
        return { paper, rotation, images: [{ jpeg, size, boxes: [
            { x: (paper.width - width) / 2, y: (paper.height - height) / 2, width, height },
        ] }] };
    }));
}

export async function exportPdf(entries: PageEntry[]): Promise<Blob> {
    const images = entries.filter((entry) => entry.kind === 'image');
    if (images.length === entries.length) return imagePdf(images);

    const { PDFDocument, degrees } = await import('pdf-lib');
    const output = await PDFDocument.create();
    const copied = new Map<number, PDFPage>();
    const groups = new Map<PdfSource, PdfEntry[]>();
    for (const entry of entries) {
        if (entry.kind !== 'pdf') continue;
        const group = groups.get(entry.source);
        if (group) group.push(entry);
        else groups.set(entry.source, [entry]);
    }
    for (const [source, pages] of groups) {
        const indices = pages.map((page) => page.index);
        // Copying follows references, which could carry left-out pages into the download: such a file is cut down first.
        const from = indices.length < source.document.getPageCount()
            ? await withoutOtherPages(await source.file.arrayBuffer(), indices)
            : source.document;
        const counterparts = await output.copyPages(from, indices);
        pages.forEach((entry, index) => {
            const page = counterparts[index];
            if (entry.rotation) page.setRotation(degrees((entry.originalRotation + entry.rotation) % 360));
            copied.set(entry.id, page);
        });
    }

    if (images.length) {
        const source = await PDFDocument.load(await imagePdf(images).arrayBuffer());
        const pages = await output.copyPages(source, source.getPageIndices());
        images.forEach((entry, index) => copied.set(entry.id, pages[index]));
    }

    for (const entry of entries) output.addPage(copied.get(entry.id)!);
    const bytes = await output.save({ updateFieldAppearances: false });
    const buffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buffer).set(bytes);
    return new Blob([buffer], { type: 'application/pdf' });
}
