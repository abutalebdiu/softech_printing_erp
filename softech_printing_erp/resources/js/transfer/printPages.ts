/**
 * M14 (FR 14-06 to 14-08): puts an order's pages on paper through the browser's own print window, where staff choose
 * the printer. Every page is first made into a picture, so that copies and black and white come out the same on any
 * printer whatever its own settings say.
 */
import { papers, type Paper } from './printPlan';

/** A page ready for paper: a picture's address, or null for the blank back of a sheet. */
export type PrintPage = { url: string; photo: boolean } | null;

/** Dots along the longer side of the paper at 200 an inch: sharp text without very large pictures. */
export function paperDots(paper: Paper): number {
    return Math.round((Math.max(papers[paper].width, papers[paper].height) / 25.4) * 200);
}

/**
 * A drawn page or a picture as an image address. One that is wider than it is tall is turned to fill the upright sheet.
 * Release the address with URL.revokeObjectURL when the printing is over.
 */
export async function pictureUrl(source: HTMLCanvasElement | ImageBitmap, paper: Paper, type: 'image/png' | 'image/jpeg'): Promise<string> {
    const turn = source.width > source.height;
    const scale = Math.min(1, paperDots(paper) / Math.max(source.width, source.height));
    const width = Math.max(1, Math.round(source.width * scale));
    const height = Math.max(1, Math.round(source.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = turn ? height : width;
    canvas.height = turn ? width : height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    if (turn) {
        context.translate(canvas.width, 0);
        context.rotate(Math.PI / 2);
    }
    context.drawImage(source, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92));
    canvas.width = canvas.height = 0;
    if (!blob) throw new Error('picture');

    return URL.createObjectURL(blob);
}

/** Opens the print window for these pages, from a hidden frame of their own so that nothing of the screen is printed. */
export async function printPages(pages: PrintPage[], paper: Paper, gray: boolean, title: string): Promise<void> {
    const frame = document.createElement('iframe');
    frame.title = title;
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;inset:auto auto 0 0';
    document.querySelector('iframe[data-print-order]')?.remove();
    frame.dataset.printOrder = '';
    document.body.append(frame);

    const page = frame.contentDocument;
    const target = frame.contentWindow;
    if (!page || !target) {
        frame.remove();
        throw new Error('print');
    }
    const { width, height } = papers[paper];
    page.title = title;
    const style = page.createElement('style');
    // A millimetre short of the paper, so that rounding never pushes a page onto a second sheet.
    style.textContent = `@page{size:${width}mm ${height}mm;margin:0}html,body{margin:0;padding:0}`
        + `div{box-sizing:border-box;width:${width}mm;height:${height - 1}mm;display:flex;align-items:center;justify-content:center;overflow:hidden;break-after:page}`
        + 'div:last-child{break-after:auto}div.photo{padding:5mm}img{display:block;max-width:100%;max-height:100%;object-fit:contain}'
        + (gray ? 'img{filter:grayscale(1)}' : '');
    page.head.append(style);
    const images: HTMLImageElement[] = [];
    for (const entry of pages) {
        const sheet = page.createElement('div');
        if (entry) {
            if (entry.photo) sheet.className = 'photo';
            const image = page.createElement('img');
            image.src = entry.url;
            images.push(image);
            sheet.append(image);
        }
        page.body.append(sheet);
    }
    await Promise.all(images.map((image) => image.decode()));
    target.addEventListener('afterprint', () => frame.remove(), { once: true });
    target.focus();
    target.print();
}
