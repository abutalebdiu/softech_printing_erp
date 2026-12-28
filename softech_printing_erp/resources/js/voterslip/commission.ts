/**
 * M09 voter slip: reads the Election Commission's PDF voter list from the lines of a PDF. This joins the font decoding
 * (ecFont.ts) and the block reading (ecList.ts), which are kept apart so Node can test each on its own.
 */
import { decodeEcText, isDrawingOrder } from './ecFont';
import { readEcList, type EcRead } from './ecList';
import type { Line } from './pdfRows';

/** The list read from the pages, or null when the pages are not a Commission list. `extras` also reads father, mother and address. */
export function readCommissionList(pages: Line[][], extras = false): EcRead | null {
    const texts = pages.flatMap((page) => page.flatMap((line) => line.cells.map((cell) => cell.text)));

    return readEcList(pages, isDrawingOrder(texts) ? decodeEcText : (text) => text.normalize('NFC'), extras);
}
