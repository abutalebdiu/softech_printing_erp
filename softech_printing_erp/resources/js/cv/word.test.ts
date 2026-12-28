import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32, zip } from '../pdf/office.ts';
import { blankDoc, type Doc } from './model.ts';
import { addFile, cvDocx } from './word.ts';

/** Reads back the stored files of a ZIP through its central directory, checking sizes and checksums. */
function unzip(bytes: Uint8Array): Record<string, Uint8Array> {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const end = bytes.length - 22;
    assert.equal(view.getUint32(end, true), 0x06054b50);
    const files: Record<string, Uint8Array> = {};
    let at = view.getUint32(end + 16, true);
    assert.equal(at + view.getUint32(end + 12, true), end, 'the directory ends where the end record starts');
    for (let index = 0; index < view.getUint16(end + 10, true); index++) {
        assert.equal(view.getUint32(at, true), 0x02014b50);
        const size = view.getUint32(at + 24, true);
        const length = view.getUint16(at + 28, true);
        const local = view.getUint32(at + 42, true);
        assert.equal(view.getUint32(local, true), 0x04034b50);
        const start = local + 30 + view.getUint16(local + 26, true);
        const data = bytes.subarray(start, start + size);
        assert.equal(crc32(data), view.getUint32(at + 16, true));
        files[decoder.decode(bytes.subarray(at + 46, at + 46 + length))] = data;
        at += 46 + length;
    }

    return files;
}

/** Every opening tag is closed in order, and no stray "<" or bare "&" is left in the text. */
function wellFormed(source: string) {
    const open: string[] = [];
    const rest = source.replace(/^<\?xml[^>]*\?>/, '').replace(/<(\/?)([\w:]+)((?:\s+[\w:]+="[^"<]*")*)\s*(\/?)>/g, (match, closing, name, attributes, empty) => {
        if (closing) assert.equal(open.pop(), name, 'closing ' + name);
        else if (!empty) open.push(name);

        return '';
    });
    assert.deepEqual(open, []);
    assert.doesNotMatch(rest, /<|&(?!amp;|lt;|gt;|quot;|apos;)/);
}

function read(doc: Doc) {
    const files = unzip(cvDocx(doc, 'Your photo'));
    const text = (name: string) => new TextDecoder('utf-8', { fatal: true }).decode(files[name]);
    for (const name of Object.keys(files)) {
        if (name.endsWith('.xml') || name.endsWith('.rels')) wellFormed(text(name));
    }
    const body = text('word/document.xml');
    const paragraphs = [...body.matchAll(/<w:p>(.*?)<\/w:p>/g)].map((match) => ({
        style: /<w:pStyle w:val="(\w+)"/.exec(match[1])?.[1] ?? '',
        text: [...match[1].matchAll(/<w:t xml:space="preserve">([^<]*)<\/w:t>|<w:tab\/>/g)].map((part) => part[1] ?? '\t').join(''),
    }));
    const styled = (style: string) => paragraphs.filter((paragraph) => paragraph.style === style).map((paragraph) => paragraph.text);

    return { files, text, body, paragraphs, styled };
}

/** A 1 by 1 PNG. */
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
/** Only the start of a JPEG that is 300 wide and 400 high: enough to read the size from. */
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 1, 144, 1, 44, 1, 1, 0x11, 0, 0xff, 0xd9]).toString('base64');

const cv = (): Doc => ({
    ...blankDoc('cv', 'en'),
    person: { name: 'Rahim <Uddin> & sons', headline: 'Designer', phone: '01700000000', email: 'rahim@example.test', address: 'House 1\nDhaka', photo: 'data:image/jpeg;base64,' + jpeg },
    summary: 'First line\nSecond line',
    experience: [{ title: 'Designer', place: 'Print House', from: '2021', to: '', details: 'Banners\nFlex' }, { title: '', place: '', from: '', to: '', details: '' }],
    education: [{ title: 'HSC', place: 'Dhaka College', from: '2018', to: '2020', details: '' }],
    skills: 'Photoshop\nCorelDRAW, Illustrator',
    languages: 'Bangla, English',
    extras: [{ label: 'Religion', value: 'Islam' }, { label: 'Height', value: '' }],
});

test('a CV has named headings, the entries with their years, a table of details and the photo', () => {
    const { files, text, body, paragraphs, styled } = read(cv());
    assert.deepEqual(styled('Title'), ['Rahim &lt;Uddin&gt; &amp; sons']);
    assert.deepEqual(styled('Subtitle'), ['Designer']);
    assert.deepEqual(styled('Heading1'), ['Summary', 'Work experience', 'Education', 'Skills', 'Languages', 'Personal details']);
    assert.deepEqual(styled('Heading2'), ['Designer, Print House\t2021 – Present', 'HSC, Dhaka College\t2018 – 2020'], 'an empty entry is left out');
    for (const line of ['01700000000 | rahim@example.test | House 1 | Dhaka', 'First line', 'Second line', 'Banners', 'Flex', 'Photoshop, CorelDRAW, Illustrator', 'Religion', 'Islam']) {
        assert.ok(paragraphs.some((paragraph) => paragraph.text === line), line);
    }
    assert.doesNotMatch(body, />Height</, 'a detail without a value is left out');
    assert.equal(body.match(/<w:tbl>/g)?.length, 2, 'the heading with the photo, and the personal details');
    for (const part of body.matchAll(/<w:tc>.*?<\/w:tc>/g)) assert.match(part[0], /<\/w:p><\/w:tc>$/, 'a cell ends with a paragraph');

    assert.deepEqual(Buffer.from(files['word/media/photo.jpeg']), Buffer.from(jpeg, 'base64'));
    assert.match(text('word/_rels/document.xml.rels'), /Id="rIdPhoto" Type="[^"]+\/image" Target="media\/photo.jpeg"/);
    assert.match(text('[Content_Types].xml'), /<Default Extension="jpeg" ContentType="image\/jpeg"\/>/);
    assert.match(body, /<a:blip r:embed="rIdPhoto"\/>/);
    // 38 mm high and, at 300 by 400, three quarters as wide.
    assert.match(body, /<wp:extent cx="1026000" cy="1368000"\/>/);
    for (const id of ['Title', 'Subtitle', 'Heading1', 'Heading2', 'ListBullet', 'DocumentType']) assert.ok(text('word/styles.xml').includes('w:styleId="' + id + '"'), id);
});

test('a PNG photo keeps its shape, and a kind without a photo carries none', () => {
    const square = read({ ...cv(), person: { ...cv().person, photo: 'data:image/png;base64,' + png } });
    assert.match(square.body, /<wp:extent cx="1026000" cy="1026000"\/>/);
    assert.ok(square.files['word/media/photo.png']);

    const ats = read({ ...cv(), kind: 'ats', layout: 'compact', extras: [] });
    assert.deepEqual(Object.keys(ats.files).filter((name) => name.includes('media')), []);
    assert.doesNotMatch(ats.body, /<w:tbl>|<w:drawing>/, 'an ATS document has no table and no picture');
    assert.doesNotMatch(ats.text('[Content_Types].xml') + ats.text('word/_rels/document.xml.rels'), /image/);
});

test('a Bangla biodata starts with its title and lists the details first', () => {
    const doc: Doc = {
        ...blankDoc('biodata', 'bn'), person: { name: 'করিম', headline: '', phone: '', email: '', address: '', photo: null },
        extras: [{ label: 'উচ্চতা', value: '৫ ফুট ৮ ইঞ্চি' }], summary: 'শান্ত স্বভাবের।',
    };
    const { styled, body, text } = read(doc);
    assert.deepEqual(styled('DocumentType'), ['বায়োডাটা']);
    assert.deepEqual(styled('Heading1'), ['ব্যক্তিগত তথ্য', 'অন্যান্য তথ্য']);
    assert.ok(body.includes('৫ ফুট ৮ ইঞ্চি'));
    assert.match(body, /<w:b\/><w:bCs\/>.{0,60}উচ্চতা/, 'Bangla is made bold with w:bCs too');
    assert.match(text('word/styles.xml'), /w:cs="Nirmala UI"/);
});

test('a letter keeps its blank lines, puts the name after the closing and lists the enclosures', () => {
    const doc: Doc = {
        ...blankDoc('application', 'en'),
        person: { ...blankDoc('cv', 'en').person, name: 'Rahim', address: 'Mirpur\n\nDhaka', phone: '017' },
        letter: { date: '1 May 2026', recipient: 'Manager', organization: 'ABC Ltd', address: 'Motijheel', subject: 'Job', body: 'Dear Sir,\n\nI apply.', enclosures: 'CV\n\nCertificate' },
    };
    const { paragraphs, styled, body } = read(doc);
    assert.deepEqual(paragraphs.map((paragraph) => paragraph.text), [
        'Rahim', 'Mirpur', 'Dhaka', '017', '1 May 2026', 'Manager', 'ABC Ltd', 'Motijheel', 'Subject: Job', 'Dear Sir,', '', 'I apply.', 'Yours sincerely,', 'Rahim', 'Enclosures:', 'CV', 'Certificate',
    ]);
    assert.deepEqual(styled('ListBullet'), ['CV', 'Certificate']);
    assert.doesNotMatch(body, /<w:tbl>|<w:drawing>/);
});

test('an empty document and a broken photo still give a sound file', () => {
    assert.match(read(blankDoc('cv', 'en')).body, /<w:body><w:p\/><w:sectPr>/);
    assert.match(read(blankDoc('cover', 'bn')).body, /<w:body><w:p\/><w:sectPr>/);
    const broken = read({ ...cv(), person: { ...cv().person, photo: 'data:image/jpeg;base64,A' } });
    assert.doesNotMatch(broken.body, /<w:drawing>/);
    // A table that ends the body is followed by a paragraph.
    assert.match(read({ ...blankDoc('biodata', 'en'), extras: [{ label: 'a', value: 'b' }] }).body, /<\/w:tbl><w:p\/><w:sectPr>|<\/w:p><w:sectPr>/);
});

test('a binary file is added to an archive without harming what is in it', () => {
    const data = Uint8Array.from({ length: 300 }, (_, index) => index % 256);
    const files = unzip(addFile(zip([{ name: 'a.txt', text: 'বাংলা' }]), 'media/b.bin', data));
    assert.deepEqual(Object.keys(files), ['a.txt', 'media/b.bin']);
    assert.equal(new TextDecoder().decode(files['a.txt']), 'বাংলা');
    assert.deepEqual(Uint8Array.from(files['media/b.bin']), data);
});
