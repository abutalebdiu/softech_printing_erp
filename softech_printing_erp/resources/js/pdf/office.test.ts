import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutFromItems, type PdfItem } from '../voterslip/pdfRows.ts';
import { CELL_LIMIT, columnName, crc32, docx, xlsx, xml, zip } from './office.ts';
import { paragraphs, tableRows, textLines } from './textLayout.ts';

const piece = (text: string, x: number, y: number, width = text.length * 5, height = 10): PdfItem => ({ text, x, y, width, height });
const lines = (items: PdfItem[]) => textLines(items, layoutFromItems(items));

/** Reads back the stored files of a ZIP through its central directory, checking sizes and checksums. */
function unzip(bytes: Uint8Array): Record<string, string> {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const end = bytes.length - 22;
    assert.equal(view.getUint32(end, true), 0x06054b50);
    const files: Record<string, string> = {};
    let at = view.getUint32(end + 16, true);
    for (let index = 0; index < view.getUint16(end + 10, true); index++) {
        assert.equal(view.getUint32(at, true), 0x02014b50);
        const size = view.getUint32(at + 24, true);
        const length = view.getUint16(at + 28, true);
        const local = view.getUint32(at + 42, true);
        assert.equal(view.getUint32(local, true), 0x04034b50);
        const start = local + 30 + view.getUint16(local + 26, true);
        const data = bytes.subarray(start, start + size);
        assert.equal(crc32(data), view.getUint32(at + 16, true));
        files[decoder.decode(bytes.subarray(at + 46, at + 46 + length))] = decoder.decode(data);
        at += 46 + length;
    }

    return files;
}

test('the checksum and the stored ZIP are the standard ones', () => {
    assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
    assert.deepEqual(unzip(zip([{ name: 'a.txt', text: 'বাংলা' }, { name: 'b/c.xml', text: '' }])), { 'a.txt': 'বাংলা', 'b/c.xml': '' });
});

test('XML text is escaped and forbidden characters are dropped', () => {
    assert.equal(xml('a<b>&"c\'\u0000\u000b\ud800\uffff\tক😀'), 'a&lt;b&gt;&amp;&quot;c&apos;\tক😀');
});

test('columns are lined up, an empty place stays empty and a spanning heading does not join them', () => {
    const items = [
        piece('Price list of the shop for the whole year', 20, 720, 260),
        piece('Item', 20, 700), piece('Qty', 150, 700), piece('Price', 260, 700),
        piece('Card', 20, 680), piece('100', 155, 680), piece('500', 270, 680),
        piece('Banner', 20, 660), piece('1,200', 262, 660),
    ];
    assert.deepEqual(tableRows(lines(items)), [
        ['Price list of the shop for the whole year', '', ''],
        ['Item', 'Qty', 'Price'],
        ['Card', '100', '500'],
        ['Banner', '', '1,200'],
    ]);
});

test('lines of running text join, and headings, short lines and list items stand alone', () => {
    const items = [
        piece('Notice', 20, 740, 60, 16),
        piece('This first line of the paragraph runs to the edge', 20, 700, 400),
        piece('and ends here.', 20, 688, 90),
        piece('A new paragraph starts after the short line and is', 20, 676, 400),
        piece('1. a list item', 20, 664, 90),
    ];
    assert.deepEqual(paragraphs(lines(items)).map((paragraph) => paragraph.cells.map((cell) => cell.text)), [
        ['Notice'],
        ['This first line of the paragraph runs to the edge and ends here.'],
        ['A new paragraph starts after the short line and is'],
        ['1. a list item'],
    ]);
    assert.deepEqual(lines([]), []);
    assert.deepEqual(paragraphs([]), []);
});

test('a Word file holds the parts Word needs, tabs between cells and a break between pages', () => {
    const files = unzip(docx([
        [{ cells: [{ text: '<নাম> & ঠিকানা', offset: 0 }, { text: 'Dhaka', offset: 200 }], size: 12 }],
        [{ cells: [{ text: 'Page two', offset: 0 }], size: 12 }],
    ]));
    assert.deepEqual(Object.keys(files), ['[Content_Types].xml', '_rels/.rels', 'word/_rels/document.xml.rels', 'word/styles.xml', 'word/document.xml']);
    const body = files['word/document.xml'];
    assert.match(body, /&lt;নাম&gt; &amp; ঠিকানা/);
    assert.match(body, /<w:tab w:val="left" w:pos="4000"\/>/);
    assert.equal(body.match(/<w:pageBreakBefore\/>/g)?.length, 1);
});

test('an Excel file writes every value as text, never as a formula', () => {
    const files = unzip(xlsx([
        { name: 'Page 1', rows: [['=1+1', '', '00123', '_x0041_'], ['x'.repeat(CELL_LIMIT + 10)]] },
        { name: 'a/b:c', rows: [['ok']] },
    ]));
    const sheet = files['xl/worksheets/sheet1.xml'];
    assert.match(sheet, /<c r="A1" t="inlineStr"><is><t xml:space="preserve">=1\+1<\/t>/);
    assert.match(sheet, /<c r="C1" t="inlineStr">/);
    assert.match(sheet, /_x005F_x0041_/);
    assert.doesNotMatch(sheet, /<f>|r="B1"/);
    assert.equal(sheet.match(/x{100,}/)?.[0].length, CELL_LIMIT);
    assert.match(files['xl/workbook.xml'], /name="a b c" sheetId="2"/);
    assert.ok(files['xl/worksheets/sheet2.xml']);
    assert.equal(columnName(0) + columnName(25) + columnName(26) + columnName(701) + columnName(702), 'AZAAZZAAA');
});
