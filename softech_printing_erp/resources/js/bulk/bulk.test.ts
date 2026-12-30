import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CsvError, decodeText, guessMapping, matchPhotos, parseCsv, readList, templateCsv, toPeople } from './csv.ts';
import { reach } from '../press/reach.ts';
import { stretched } from '../press/stretch.ts';
import { cardShapes, cardSizes, defaultPlaces, type CardInput, type CardKind } from './design.ts';
import { cardStyles } from './looks.ts';

const bytes = (text: string) => new TextEncoder().encode(text);

test('a CSV file is read with quotes, new lines and either separator', () => {
    assert.deepEqual(parseCsv('name,roll\r\n"করিম, মোঃ",১০১\r\n\r\n"দুই ""লাইন""\nনাম",102\n'), [
        ['name', 'roll'], ['করিম, মোঃ', '১০১'], ['দুই "লাইন"\nনাম', '102'],
    ]);
    assert.deepEqual(parseCsv('a;b;c\n1;2;3'), [['a', 'b', 'c'], ['1', '2', '3']]);
    assert.deepEqual(parseCsv(decodeText(bytes('﻿নাম\nরহিম'))), [['নাম'], ['রহিম']]);
});

test('Excel files that lose Bangla are refused, its Unicode text is read', () => {
    assert.throws(() => decodeText(new Uint8Array([0x4e, 0x61, 0x6d, 0x65, 0x0a, 0x93, 0xfa])), (error: CsvError) => error.code === 'encoding');
    assert.equal(decodeText(new Uint8Array([0xff, 0xfe, 0x41, 0x00])), 'A');
});

test('columns are found by their headings, in Bangla or English', () => {
    assert.deepEqual(guessMapping(['Roll', 'Student Name', 'Blood Group', 'Class']), { mapping: { name: 1, roll: 0, group: 3, extra: 2 }, hasHeader: true });
    assert.deepEqual(guessMapping(['নাম', 'রোল', 'শ্রেণি', 'রক্তের গ্রুপ']), { mapping: { name: 0, roll: 1, group: 2, extra: 3 }, hasHeader: true });
    assert.deepEqual(guessMapping(['রহিম উদ্দিন', '১০১']), { mapping: { name: 0, roll: 1, group: -1, extra: -1 }, hasHeader: false });
    assert.deepEqual(toPeople([['১০১', 'রহিম'], ['', '']], { name: 1, roll: 0, group: -1, extra: -1 }), [{ name: 'রহিম', roll: '১০১', group: '', extra: '' }]);
});

test('a list names what is wrong with it', () => {
    assert.equal(readList(bytes('name,roll\nরহিম,1')).rows.length, 1);
    assert.throws(() => readList(bytes('name,roll\n')), (error: CsvError) => error.code === 'empty');
    assert.throws(() => readList(bytes('name\n' + 'x\n'.repeat(501))), (error: CsvError) => error.code === 'tooMany');
    assert.equal(templateCsv(['নাম', 'রোল']), '﻿"নাম","রোল"\r\n');
});

test('a photo is matched by the roll number in its name, in either digits', () => {
    const people = [{ name: 'a', roll: '১০১', group: '', extra: '' }, { name: 'b', roll: '102', group: '', extra: '' }, { name: 'c', roll: '', group: '', extra: '' }];
    assert.deepEqual(matchPhotos(people, ['102.JPG', '101.jpg', 'x.png']), [1, 0, null]);
});

function input(kind: CardKind): CardInput {
    const text = {
        org: 'ডেমো', heading: 'প্রবেশপত্র', signer: 'প্রধান', secondSigner: 'শ্রেণি', body: 'ভবন', extraLabel: 'রক্ত', photoWord: 'ছবি',
        rollLabel: 'রোল', nameLabel: 'নাম', groupLabel: 'শ্রেণি', dateWord: 'তারিখ', intro: 'এই', centreLabel: 'কেন্দ্র',
    };

    return {
        kind, style: 'classic', size: cardSizes[kind], color: '#174ea6', text, person: { name: 'রহিম', roll: '১০১', group: 'দশম', extra: 'B+' },
        photo: null, logo: null, signature: null, background: null, places: defaultPlaces(kind),
    };
}

test('every look stays on its card, at its own size and stretched', () => {
    const picture = { width: 10, height: 10 } as never;
    for (const style of cardStyles) {
        for (const kind of ['id', 'admit', 'certificate'] as const) {
            for (const size of [cardSizes[kind], { width: cardSizes[kind].width * 1.5, height: cardSizes[kind].height * 0.8 }]) {
                for (const [x, y] of cardShapes({ ...input(kind), style, size, logo: picture, signature: picture, photo: picture }).flatMap(reach)) {
                    assert.ok(x >= 0 && x <= size.width + 0.01 && y >= 0 && y <= size.height + 0.01, `${style} ${kind} has a shape off the card`);
                }
            }
        }
    }
});

test('every look says the same things', () => {
    for (const style of cardStyles) {
        for (const kind of ['id', 'admit', 'certificate'] as const) {
            const written = cardShapes({ ...input(kind), style }).flatMap((shape) => shape.kind === 'text' ? [shape.text] : []).join('\n');
            for (const value of ['ডেমো', 'রহিম', '১০১', 'দশম', 'B+', 'প্রধান']) {
                assert.ok(written.includes(value), `${style} ${kind} leaves out ${value}`);
            }
        }
    }
});

test('over the shop\'s own design only the details are written', () => {
    const shapes = cardShapes({ ...input('id'), background: { width: 10, height: 10 } as never });
    const texts = shapes.filter((shape) => shape.kind === 'text').map((shape) => shape.text);
    assert.ok(texts.includes('রহিম'));
    assert.ok(!texts.includes('ডেমো'));
    assert.equal(shapes[0].kind, 'image');
    const same = stretched(shapes, cardSizes.id, cardSizes.id);
    assert.equal(same, shapes);
});
