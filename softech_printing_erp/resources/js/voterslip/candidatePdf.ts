import { canvasBlob } from '../photo/canvas';
import { imageDocumentPdf } from '../photo/exports';
import { candidateSlot, designFor, packBits, slipsPerPage, type Box, type Candidate } from './candidate';
import { drawData, drawStatic, loadPictures, slipLines } from './candidateDraw';
import type { PerSheet, Printer, SlipLang, Voter } from './model';
import { loadSlipFonts } from './slip';

/** The dots per inch of a voter's lines. One bit a dot needs more of them than a grey picture to look as clean. */
const DATA_DPI = 400;

async function deflate(bytes: Uint8Array): Promise<ArrayBuffer> {
    return new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
}

/**
 * The candidate slips of one batch on A4 sheets, four to fourteen to a sheet (FR-09-09, 09-10). The candidate's part is one picture, kept once and
 * placed on every slip; only each voter's lines are added, in black and white, so a batch stays a small file. Like
 * the plain slips, the file is built in memory and handed to the person to save: it is not stored or sent anywhere.
 */
export async function candidatePdf(voters: Voter[], lang: SlipLang, date: string, candidate: Candidate, printer: Printer | null, size: PerSheet): Promise<Blob> {
    await loadSlipFonts();
    const design = designFor(candidate.design, size);
    const perPage = slipsPerPage(design);
    const canvas = document.createElement('canvas');
    drawStatic(canvas, design, candidate, await loadPictures(candidate), lang, printer);
    const shared = { jpeg: await (await canvasBlob(canvas, 'image/jpeg', 0.9)).arrayBuffer(), size: { width: canvas.width, height: canvas.height } };
    const pages = [];

    for (let first = 0; first < voters.length; first += perPage) {
        const slips = voters.slice(first, first + perPage);
        const places: Box[] = slips.map((_, offset) => candidateSlot(offset, design));
        const data = [];
        for (const [offset, voter] of slips.entries()) {
            drawData(canvas, design, slipLines(voter, lang, date), DATA_DPI);
            const { data: pixels, width, height } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
            const place = places[offset];
            data.push({
                bits: await deflate(packBits(pixels, width, height)), size: { width, height },
                boxes: [{ x: place.x + design.data.x, y: place.y + design.data.y, width: design.data.width, height: design.data.height }],
            });
        }
        pages.push({ images: [{ ...shared, boxes: places }, ...data], paper: design.paper });
    }
    canvas.width = canvas.height = 0;

    return imageDocumentPdf(pages);
}
