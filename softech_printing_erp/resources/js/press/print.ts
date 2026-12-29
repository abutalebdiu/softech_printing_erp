/* Sends sheets made of pictures straight to the printer, one sheet to a page, at their true size. */
import type { Box, Size } from './layout';

export type PrintedSheet = {
    images: (Box & { url: string })[];
    marks: { from: { x: number; y: number }; to: { x: number; y: number } }[];
};

export async function printSheets(sheets: PrintedSheet[], paper: Size, title: string): Promise<void> {
    document.querySelectorAll('iframe[data-print-sheets]').forEach((old) => old.remove());
    const frame = document.createElement('iframe');
    frame.title = title;
    frame.dataset.printSheets = '1';
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;inset:auto auto 0 0';
    document.body.append(frame);
    const page = frame.contentDocument;
    const view = frame.contentWindow;
    if (!page || !view) {
        frame.remove();
        throw new Error('print');
    }
    page.title = title;
    const style = page.createElement('style');
    // A hair under the paper's height, so that rounding never pushes a blank page after each sheet.
    style.textContent = `@page{size:${paper.width}mm ${paper.height}mm;margin:0}html,body{margin:0;padding:0}`
        + `section{position:relative;width:${paper.width}mm;height:${paper.height - 0.4}mm;overflow:hidden;break-after:page}section:last-child{break-after:auto}`
        + 'img,i{position:absolute;display:block}i{border:solid #595959;border-width:0}';
    page.head.append(style);
    const pictures: HTMLImageElement[] = [];
    for (const sheet of sheets) {
        const section = page.createElement('section');
        for (const { url, x, y, width, height } of sheet.images) {
            const image = page.createElement('img');
            Object.assign(image.style, { left: x + 'mm', top: y + 'mm', width: width + 'mm', height: height + 'mm' });
            image.src = url;
            section.append(image);
            pictures.push(image);
        }
        for (const { from, to } of sheet.marks) {
            const line = page.createElement('i');
            Object.assign(line.style, {
                left: from.x + 'mm', top: from.y + 'mm', width: to.x - from.x + 'mm', height: to.y - from.y + 'mm',
                borderTopWidth: from.y === to.y ? '0.12mm' : '0', borderLeftWidth: from.x === to.x ? '0.12mm' : '0',
            });
            section.append(line);
        }
        page.body.append(section);
    }
    await Promise.all(pictures.map((image) => image.decode()));
    view.addEventListener('afterprint', () => frame.remove(), { once: true });
    view.focus();
    view.print();
}
