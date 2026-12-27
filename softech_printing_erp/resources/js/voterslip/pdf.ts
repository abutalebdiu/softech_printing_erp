import { canvasBlob } from '../photo/canvas';
import { imageDocumentPdf } from '../photo/exports';
import { PAPER, slipContent, slotOf, type PerSheet, type SlipLang, type Voter } from './model';
import { drawSlip, slipPixels } from './slip';

/**
 * The slips of one batch on A4 sheets, four, six or eight to a sheet (FR-09-09, 09-10). Each slip is drawn as a
 * picture so that Bangla letters print the same on every computer. The file is built in memory and handed to the
 * person to save: it is not stored or sent anywhere.
 */
export async function batchPdf(voters: Voter[], lang: SlipLang, election: string, date: string, perSheet: PerSheet = 8): Promise<Blob> {
    const canvas = document.createElement('canvas');
    const pages = [];
    // A canvas draws with whatever fonts have arrived and does not wait, so they are asked for first.
    await Promise.allSettled(['Roboto', 'SolaimanLipi'].flatMap((family) => [400, 700].map((weight) => document.fonts.load(`${weight} 16px ${family}`))));

    for (let first = 0; first < voters.length; first += perSheet) {
        const images = [];
        for (const [offset, voter] of voters.slice(first, first + perSheet).entries()) {
            drawSlip(canvas, slipContent(voter, lang, election, date), perSheet);
            const jpeg = await (await canvasBlob(canvas, 'image/jpeg', 0.92)).arrayBuffer();
            images.push({ jpeg, size: slipPixels(perSheet), boxes: [slotOf(offset, perSheet)] });
        }
        pages.push({ images, paper: { width: PAPER.width, height: PAPER.height } });
    }
    canvas.width = canvas.height = 0;

    return imageDocumentPdf(pages);
}
