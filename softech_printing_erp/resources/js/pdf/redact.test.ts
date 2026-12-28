import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inflateSync } from 'node:zlib';
import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import { boxBetween, boxPixels, isBox, movedBox, picturePdf, resizedBox, turnedBox } from './redact.ts';

const rounded = (box: object) => Object.fromEntries(Object.entries(box).map(([key, value]) => [key, Math.round(value * 1000) / 1000]));

test('a box is taken from any two corners, kept on the page, and a click is not a box', () => {
    assert.deepEqual(rounded(boxBetween(0.6, 0.5, 0.2, 0.1)), { x: 0.2, y: 0.1, width: 0.4, height: 0.4 });
    assert.deepEqual(rounded(boxBetween(-1, 0.9, 0.5, 2)), { x: 0, y: 0.9, width: 0.5, height: 0.1 });
    assert.equal(isBox(boxBetween(0.5, 0.5, 0.501, 0.9)), false);
    assert.equal(isBox(boxBetween(0.5, 0.5, 0.6, 0.6)), true);
    assert.deepEqual(rounded(movedBox({ x: 0.8, y: 0, width: 0.1, height: 0.1 }, 0.5, -0.5)), { x: 0.9, y: 0, width: 0.1, height: 0.1 });
    assert.deepEqual(rounded(resizedBox({ x: 0.8, y: 0.5, width: 0.1, height: 0.1 }, 0.5, -0.5)), { x: 0.8, y: 0.5, width: 0.2, height: 0.005 });
});

test('a box turns with its page and comes back', () => {
    const box = { x: 0.1, y: 0.2, width: 0.3, height: 0.05 };
    // Turned clockwise, the top of the page goes to the right side.
    assert.deepEqual(rounded(turnedBox(box, 90)), { x: 0.75, y: 0.1, width: 0.05, height: 0.3 });
    assert.deepEqual(rounded(turnedBox(box, 180)), { x: 0.6, y: 0.75, width: 0.3, height: 0.05 });
    for (const degrees of [0, 90, 180, 270]) assert.deepEqual(rounded(turnedBox(turnedBox(box, degrees), (360 - degrees) % 360)), box);
    assert.deepEqual(turnedBox(box, -90), turnedBox(box, 270));
});

test('the painted pixels cover the whole box', () => {
    assert.deepEqual(boxPixels({ x: 0.101, y: 0.199, width: 0.5, height: 0.5 }, 100, 200), { x: 10, y: 39, width: 51, height: 101 });
    assert.deepEqual(boxPixels({ x: 0.9, y: 0.9, width: 0.5, height: 0.5 }, 100, 100), { x: 90, y: 90, width: 10, height: 10 });
});

/** A plain grey JPEG, 8 by 8 pixels, standing in for the picture of a blacked-out page. */
const jpeg = Uint8Array.from(Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////'
    + 'wgALCAAIAAgBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64',
));

const secret = 'SECRET-4471-ACCOUNT';

/** A source that hides the secret in every place the new file must not carry over. */
async function sourcePdf(): Promise<Uint8Array> {
    const source = await PDFDocument.create();
    const font = await source.embedFont(StandardFonts.Helvetica);
    source.setTitle(secret);
    source.setAuthor(secret);
    const page = source.addPage([200, 100]);
    page.drawText(secret, { x: 10, y: 50, size: 12, font });
    page.node.set(PDFName.of('Annots'), source.context.obj([source.context.register(source.context.obj({
        Type: 'Annot', Subtype: 'Text', Rect: [10, 10, 30, 30], Contents: PDFString.of(secret),
    }))]));
    await source.attach(new TextEncoder().encode(secret), 'note.txt');

    return source.save({ useObjectStreams: false });
}

async function read(bytes: Uint8Array) {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const task = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false, verbosity: pdfjs.VerbosityLevel.ERRORS });
    const document = await task.promise;
    let text = '';
    let annotations = 0;
    const sizes: number[][] = [];
    for (let number = 1; number <= document.numPages; number++) {
        const page = await document.getPage(number);
        text += (await page.getTextContent()).items.map((item) => ('str' in item ? item.str : '')).join('');
        annotations += (await page.getAnnotations()).length;
        sizes.push(page.view.slice(2));
    }
    const { info, metadata } = await document.getMetadata();
    const attachments = await document.getAttachments();
    await task.destroy();

    return { text, annotations, sizes, info: info as Record<string, unknown>, metadata, attachments };
}

/** The file as text, with every compressed stream unpacked. */
function everything(bytes: Uint8Array): string {
    const raw = Buffer.from(bytes).toString('latin1');
    const streams = [...raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map(([, body]) => {
        try {
            return inflateSync(Buffer.from(body, 'latin1')).toString('latin1');
        } catch {
            return '';
        }
    });

    return raw + streams.join('');
}

test('the new file made from page pictures has no text, comments, attachments or file details', async () => {
    const source = await sourcePdf();
    const before = await read(source);
    assert.match(before.text, /SECRET-4471/);
    assert.equal(before.info.Title, secret);
    assert.ok(before.attachments);

    const output = await picturePdf([{ width: 200, height: 100, jpeg }, { width: 595, height: 842, jpeg }]);
    const after = await read(output);
    assert.equal(after.text, '');
    assert.equal(after.annotations, 0);
    assert.equal(after.attachments, null);
    assert.equal(after.metadata, null);
    for (const key of ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer', 'CreationDate', 'ModDate']) assert.equal(after.info[key], undefined, key);
    assert.deepEqual(after.sizes, [[200, 100], [595, 842]]);
    const contents = everything(output);
    assert.doesNotMatch(contents, /SECRET|4471|\/BaseFont|\bTj\b|\bTJ\b|\/Annot\b|\/Annots \[\s*\d|\/Metadata|\/Info\b|EmbeddedFile/);
});
