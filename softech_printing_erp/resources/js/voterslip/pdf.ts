import { canvasBlob } from '../photo/canvas';
import { imageDocumentPdf } from '../photo/exports';
import { PER_SHEET, SHEET, slipContent, slotOf, type SlipLang, type Voter } from './model';
import { drawSlip, SLIP_PIXELS } from './slip';

/**
 * The slips of one batch on A4 sheets, eight to a sheet (FR-09-09, 09-10). Each slip is drawn as a picture so that
 * Bangla letters print the same on every computer. The file is built in memory and handed to the person to save: it
 * is not stored or sent anywhere, and the batch is cleared from the screen once it is made.
 */
export async function batchPdf(voters: Voter[], lang: SlipLang, election: string, date: string): Promise<Blob> {
    const canvas = document.createElement('canvas');
    const pages = [];

    for (let first = 0; first < voters.length; first += PER_SHEET) {
        const images = [];
        for (const [offset, voter] of voters.slice(first, first + PER_SHEET).entries()) {
            drawSlip(canvas, slipContent(voter, lang, election, date));
            const jpeg = await (await canvasBlob(canvas, 'image/jpeg', 0.92)).arrayBuffer();
            images.push({ jpeg, size: { ...SLIP_PIXELS }, boxes: [slotOf(offset)] });
        }
        pages.push({ images, paper: { width: SHEET.width, height: SHEET.height } });
    }
    canvas.width = canvas.height = 0;

    return imageDocumentPdf(pages);
}
