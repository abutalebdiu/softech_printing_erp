/*
 * Puts the items onto the PDF itself. Flattened, they become part of the page. Otherwise each is a stamp on the page,
 * which a PDF reader can still move or delete.
 */
import { combine, bounds, ontoPage, quarter, type Matrix } from '../press/place';
import type { Item } from './items';
import type { ItemPicture } from './pictures';

export async function filledPdf(file: File, items: Item[], pictures: Map<number, ItemPicture>, flatten: boolean): Promise<Blob> {
    const lib = await import('pdf-lib');
    const output = await lib.PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
    if (flatten) {
        try {
            // The form's own fields, if it has any, keep the look they already have.
            const form = output.getForm();
            if (form.getFields().length) form.flatten({ updateFieldAppearances: false });
        } catch {
            // A form pdf-lib cannot flatten is left fillable; the writing is still added below.
        }
    }
    const pages = output.getPages();

    for (const item of items) {
        const page = pages[item.page];
        const picture = pictures.get(item.id);
        if (!page || !picture) continue;
        const image = await output.embedPng(picture.png);
        const crop = page.getCropBox();
        const turn = quarter(page.getRotation().angle);
        const natural = { width: crop.width, height: crop.height };
        const shown = turn % 180 === 0 ? natural : { width: natural.height, height: natural.width };
        const left = item.x * shown.width;
        const bottom = shown.height - item.y * shown.height - picture.height;
        const [a, b, c, d, e, f] = combine([picture.width, 0, 0, picture.height, left, bottom], ontoPage(natural, turn));
        const matrix: Matrix = [a, b, c, d, e + crop.x, f + crop.y];

        if (flatten) {
            const name = page.node.newXObject('Im', image.ref);
            page.pushOperators(lib.pushGraphicsState(), lib.concatTransformationMatrix(...matrix), lib.drawObject(name), lib.popGraphicsState());
            continue;
        }
        const rect = bounds(matrix);
        const look = output.context.formXObject([
            lib.pushGraphicsState(),
            lib.concatTransformationMatrix(matrix[0], matrix[1], matrix[2], matrix[3], matrix[4] - rect.x, matrix[5] - rect.y),
            lib.drawObject('Item'),
            lib.popGraphicsState(),
        ], { BBox: output.context.obj([0, 0, rect.width, rect.height]), Resources: { XObject: { Item: image.ref } } });
        page.node.addAnnot(output.context.register(output.context.obj({
            Type: 'Annot',
            Subtype: 'Stamp',
            Rect: [rect.x, rect.y, rect.x + rect.width, rect.y + rect.height],
            AP: { N: output.context.register(look) },
            // Printed with the page.
            F: 4,
            Contents: lib.PDFHexString.fromText(item.text),
        })));
    }

    const bytes = await output.save({ updateFieldAppearances: false });
    const buffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buffer).set(bytes);

    return new Blob([buffer], { type: 'application/pdf' });
}
