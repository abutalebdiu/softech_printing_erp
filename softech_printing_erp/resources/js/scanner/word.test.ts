import assert from 'node:assert/strict';
import { test } from 'node:test';
import { docx } from '../pdf/office.ts';
import { scanParagraphs } from './word.ts';

test('each line of the text box is a paragraph, and pages without text are left out', () => {
    const pages = scanParagraphs(['  First line\r\n\r\nName:\tRahim  ', '   ', 'পাতা দুই']);
    assert.deepEqual(pages.map((page) => page.map((paragraph) => paragraph.cells.map((cell) => cell.text))), [
        [['First line'], [''], ['Name:', 'Rahim']],
        [['পাতা দুই']],
    ]);
    assert.deepEqual(scanParagraphs(['', ' \n ']), []);
});

test('the Word file holds the lines as text, with each scanned page on a page of its own', () => {
    // The parts of the archive are stored without compression, so the document can be read straight from the bytes.
    const file = new TextDecoder().decode(docx(scanParagraphs(['<b> & ক\nTwo\tcells', 'Second page'])));
    const body = file.slice(file.indexOf('<w:body>'), file.indexOf('</w:body>'));
    const paragraphs = [...body.matchAll(/<w:p>(.*?)<\/w:p>/g)].map((match) => [...match[1].matchAll(/<w:t xml:space="preserve">([^<]*)<\/w:t>|<w:tab\/>/g)].map((part) => part[1] ?? '\t').join(''));
    assert.deepEqual(paragraphs, ['&lt;b&gt; &amp; ক', 'Two\tcells', 'Second page']);
    assert.equal(body.match(/<w:pageBreakBefore\/>/g)?.length, 1);
    assert.match(body, /<w:pageBreakBefore\/>.*Second page/);
});
