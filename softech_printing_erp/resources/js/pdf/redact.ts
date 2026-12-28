/**
 * Blacking out parts of a page (FR-06-15). A box is only a place on the page: what makes the redaction real is that the
 * page is drawn as a picture, the boxes are painted into the picture, and a new PDF is made from the pictures alone.
 * Nothing of the source file (text, objects, links, comments, form data, attachments, file details) is carried over.
 * This file keeps no value import from another file of the project, so it is tested without a browser.
 */

/** A rectangle as parts (0 to 1) of the page as it is shown, measured from its top-left corner. */
export type Box = { x: number; y: number; width: number; height: number };

/** A drag smaller than this part of the page is taken for a click, not a box. */
export const SMALLEST_BOX = 0.005;

const within = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The box between two opposite corners, in whatever order they were drawn, cut off at the edges of the page. */
export function boxBetween(ax: number, ay: number, bx: number, by: number): Box {
    const [left, right] = [within(Math.min(ax, bx), 0, 1), within(Math.max(ax, bx), 0, 1)];
    const [top, bottom] = [within(Math.min(ay, by), 0, 1), within(Math.max(ay, by), 0, 1)];

    return { x: left, y: top, width: right - left, height: bottom - top };
}

export const isBox = (box: Box) => box.width >= SMALLEST_BOX && box.height >= SMALLEST_BOX;

/** Moves a box without letting it leave the page. */
export function movedBox(box: Box, across: number, down: number): Box {
    return { ...box, x: within(box.x + across, 0, 1 - box.width), y: within(box.y + down, 0, 1 - box.height) };
}

/** Widens or heightens a box from its top-left corner, without letting it leave the page or vanish. */
export function resizedBox(box: Box, wider: number, taller: number): Box {
    return {
        ...box,
        width: within(box.width + wider, SMALLEST_BOX, 1 - box.x),
        height: within(box.height + taller, SMALLEST_BOX, 1 - box.y),
    };
}

/** Where a box lies after the page is turned clockwise by 0, 90, 180 or 270 degrees. */
export function turnedBox({ x, y, width, height }: Box, degrees: number): Box {
    switch (((degrees % 360) + 360) % 360) {
        case 90: return { x: 1 - y - height, y: x, width: height, height: width };
        case 180: return { x: 1 - x - width, y: 1 - y - height, width, height };
        case 270: return { x: y, y: 1 - x - width, width: height, height: width };
        default: return { x, y, width, height };
    }
}

/** The pixels a box covers in a picture of the page. Edges are rounded outwards, so nothing under the box shows. */
export function boxPixels(box: Box, width: number, height: number): Box {
    const left = within(Math.floor(box.x * width), 0, width);
    const top = within(Math.floor(box.y * height), 0, height);
    const right = within(Math.ceil((box.x + box.width) * width), 0, width);
    const bottom = within(Math.ceil((box.y + box.height) * height), 0, height);

    return { x: left, y: top, width: right - left, height: bottom - top };
}

/** One page of the new file: its size in points and the JPEG picture that fills it. */
export type PagePicture = { width: number; height: number; jpeg: Uint8Array };

/**
 * A new PDF that holds the pictures and nothing else. It is made from an empty document without the usual details
 * (no title, author, producer or dates), so there is nothing to strip afterwards.
 */
export async function picturePdf(pages: PagePicture[]): Promise<Uint8Array<ArrayBuffer>> {
    const { PDFDocument } = await import('pdf-lib');
    const document = await PDFDocument.create({ updateMetadata: false });
    for (const { width, height, jpeg } of pages) {
        const image = await document.embedJpg(jpeg);
        document.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
    }
    const bytes = await document.save();
    const output = new Uint8Array(bytes.byteLength);
    output.set(bytes);

    return output;
}
