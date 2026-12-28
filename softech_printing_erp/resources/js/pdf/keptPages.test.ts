import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodePDFRawStream, PDFDocument, PDFName, PDFRawStream, PDFString } from 'pdf-lib';
import { withoutOtherPages } from './keptPages.ts';

/** Everything written in a PDF: every object, with the streams unpacked. */
async function everything(bytes: Uint8Array): Promise<string> {
    const document = await PDFDocument.load(bytes, { updateMetadata: false });

    return document.context.enumerateIndirectObjects().map(([, object]) => object instanceof PDFRawStream
        ? object.dict.toString() + Buffer.from(decodePDFRawStream(object).decode()).toString('latin1')
        : object.toString()).join('\n');
}

const secretsIn = (text: string) => [...new Set(text.match(/SECRET-[A-Z-]+/g))].sort();

/** Copies the kept pages into a new PDF, as the download does. */
async function copied(from: PDFDocument, kept: number[]): Promise<Uint8Array> {
    const output = await PDFDocument.create();
    for (const page of await output.copyPages(from, kept)) output.addPage(page);

    return output.save({ updateFieldAppearances: false });
}

async function shownText(bytes: Uint8Array): Promise<string[]> {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const task = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false, verbosity: pdfjs.VerbosityLevel.ERRORS });
    const document = await task.promise;
    const pages: string[] = [];
    for (let number = 1; number <= document.numPages; number++) {
        const content = await (await document.getPage(number)).getTextContent();
        pages.push(content.items.map((item) => 'str' in item ? item.str : '').join(' '));
    }
    await task.destroy();

    return pages;
}

const text = (value: string) => `BT /F1 12 Tf 10 50 Td (${value}) Tj ET`;
const rect = [0, 0, 50, 10];

/** Two pages. The second holds secrets, and the first reaches them in every way a page can. */
async function linkedPages(): Promise<Uint8Array> {
    const source = await PDFDocument.create();
    const { context } = source;
    const [first, second] = [source.addPage([200, 100]), source.addPage([200, 100])];
    const font = context.register(context.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica' }));
    // These forms have no resources of their own: they draw with the font of the page that uses them.
    const form = (value: string) => context.register(context.stream(text(value), { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 200, 100] }));

    // One list of resources for both pages, as many PDF writers make it.
    const shared = context.nextRef();
    // A form that names the shared list as its own resources, and is in that list itself.
    const nested = context.register(context.stream('/Kept Do', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 200, 100], Resources: shared }));
    context.assign(shared, context.obj({ Font: { F1: font }, XObject: { Kept: form('KEPT-FORM'), Nested: nested, Other: form('SECRET-SHARED-FORM') } }));
    for (const page of [first, second]) page.node.set(PDFName.of('Resources'), shared);
    first.node.set(PDFName.of('Contents'), context.register(context.stream(text('KEPT-TEXT') + ' /Nested Do')));
    second.node.set(PDFName.of('Contents'), context.register(context.stream(text('SECRET-PAGE-TEXT') + ' /Other Do')));

    const annotation = (entries: Record<string, unknown>) => context.register(context.obj({ Type: 'Annot', Rect: rect, ...entries } as never));

    // One form field with a part on each page.
    const parent = context.nextRef();
    const appearance = context.register(context.stream('/Kept Do', { Type: 'XObject', Subtype: 'Form', BBox: rect, Resources: shared }));
    const keptPart = annotation({ Subtype: 'Widget', Parent: parent, T: PDFString.of('kept'), V: PDFString.of('KEPT-VALUE'), AP: { N: appearance } });
    const otherPart = annotation({ Subtype: 'Widget', Parent: parent, T: PDFString.of('other'), V: PDFString.of('SECRET-FIELD'), P: second.ref });
    context.assign(parent, context.obj({ FT: 'Tx', Kids: [keptPart, otherPart] }));

    // A field held apart from its box keeps what was typed on the field. A reset button on the first page names it.
    const apart = context.nextRef();
    const apartBox = annotation({ Subtype: 'Widget', Parent: apart, P: second.ref });
    context.assign(apart, context.obj({ FT: 'Tx', V: PDFString.of('SECRET-APART-FIELD'), Kids: [apartBox] }));
    const button = annotation({ Subtype: 'Widget', FT: 'Btn', A: { S: 'ResetForm', Fields: [apart] } });
    source.catalog.set(PDFName.of('AcroForm'), context.obj({ Fields: [parent, apart, button] }));

    // A signature box points at the whole document.
    const signature = annotation({ Subtype: 'Widget', FT: 'Sig', V: { Type: 'Sig', Reference: [{ Type: 'SigRef', Data: context.trailerInfo.Root }] } });
    source.catalog.set(PDFName.of('Outlines'), context.register(context.obj({ Type: 'Outlines', Title: PDFString.of('SECRET-BOOKMARK') })));
    // An editing program's private copy of the page.
    first.node.set(PDFName.of('PieceInfo'), context.obj({ App: { Private: PDFString.of('SECRET-PRIVATE') } }));

    const note = annotation({ Subtype: 'Text', Contents: PDFString.of('SECRET-NOTE') });
    first.node.set(PDFName.of('Annots'), context.obj([
        annotation({ Subtype: 'Link', Dest: [second.ref, 'Fit'] }),
        annotation({ Subtype: 'Link', A: { S: 'GoTo', D: [second.ref, 'Fit'] } }),
        annotation({ Subtype: 'Text', Contents: PDFString.of('KEPT-REPLY'), IRT: note }),
        keptPart, button, signature,
    ]));
    second.node.set(PDFName.of('Annots'), context.obj([note, otherPart, apartBox]));

    return source.save({ useObjectStreams: false });
}

test('nothing on a kept page carries a left-out page into the download', async () => {
    const source = await linkedPages();
    // Copied as it is, this file does take the left-out page along.
    assert.ok(secretsIn(await everything(await copied(await PDFDocument.load(source), [0]))).includes('SECRET-PAGE-TEXT'));

    const bytes = await copied(await withoutOtherPages(source, [0]), [0]);
    const written = await everything(bytes);
    assert.deepEqual(secretsIn(written), []);
    for (const kept of ['KEPT-TEXT', 'KEPT-FORM', 'KEPT-VALUE', 'KEPT-REPLY']) assert.ok(written.includes(kept), kept);
    assert.match((await shownText(bytes))[0], /KEPT-TEXT.*KEPT-FORM/);
});

test('pages that take their size and resources from the page tree keep them, and only their own', async () => {
    const source = await PDFDocument.create();
    const { context } = source;
    const pages = [1, 2, 3].map(() => source.addPage());
    const font = context.register(context.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica' }));
    const forms = Object.fromEntries(['ONE', 'SECRET-TWO', 'THREE'].map((word, index) => [
        'Fm' + index, context.register(context.stream(text(word), { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 200, 100] })),
    ]));
    const tree = source.catalog.Pages();
    tree.set(PDFName.of('Resources'), context.obj({ Font: { F1: font }, XObject: forms }));
    tree.set(PDFName.of('MediaBox'), context.obj([0, 0, 200, 100]));
    pages.forEach((page, index) => {
        page.node.delete(PDFName.of('Resources'));
        page.node.delete(PDFName.of('MediaBox'));
        page.node.set(PDFName.of('Contents'), context.register(context.stream(`/Fm${index} Do`)));
    });

    const bytes = await copied(await withoutOtherPages(await source.save(), [2, 0]), [2, 0]);
    assert.deepEqual(secretsIn(await everything(bytes)), []);
    assert.deepEqual(await shownText(bytes), ['THREE', 'ONE']);
    assert.deepEqual((await PDFDocument.load(bytes)).getPage(0).getSize(), { width: 200, height: 100 });
});
