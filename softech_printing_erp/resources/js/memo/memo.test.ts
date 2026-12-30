import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reach } from '../press/reach.ts';
import { memoKinds, memoPlaces, memoPlan, memoShapes, memoSizes, serialAt, serialSpot, serialText, type MemoDesign, type MemoWords } from './design.ts';
import { memoStyles } from './looks.ts';

const words: MemoWords = {
    kinds: { memo: 'ক্যাশ মেমো', bill: 'বিল', challan: 'চালান', receipt: 'টাকার রসিদ' }, duplicate: 'অনুলিপি', phone: 'মোবাইল', serial: 'ক্রমিক',
    date: 'তারিখ', name: 'নাম', address: 'ঠিকানা', no: 'নং', details: 'বিবরণ', quantity: 'পরিমাণ', price: 'দর', amount: 'টাকা', total: 'মোট',
    inWords: 'কথায়', buyer: 'ক্রেতা', seller: 'বিক্রেতা', receipt: ['ক', 'খ', 'গ'], taka: '৳',
};

const design: MemoDesign = {
    shop: { name: 'ডেমো স্টোর', tagline: 'স্টেশনারি', owner: 'রহিম', address: 'সদর', phone: '01700-000000', note: 'ফেরত নেই' },
    style: 'classic', kind: 'memo', rows: 12, rate: true, words: true, color: '#174ea6', size: 'a5', logo: null,
};

test('every look of every kind of leaf stays inside its size', () => {
    const logo = { width: 10, height: 10 } as never;
    for (const style of memoStyles) {
        for (const kind of memoKinds) {
            for (const size of ['a5', 'a6', 'demy8'] as const) {
                const leaf = memoSizes[size];
                for (const [x, y] of memoShapes({ ...design, style, kind, size, rows: 24 }, words, logo, 'original').flatMap(reach)) {
                    assert.ok(x >= 0 && x <= leaf.width + 0.01 && y >= 0 && y <= leaf.height + 0.01, `${style} ${kind} ${size} has a shape off the leaf`);
                }
                assert.ok(serialSpot(size).x < leaf.width / 2);
            }
        }
    }
});

test('every look says who the shop is, in one ink', () => {
    for (const style of memoStyles) {
        const shapes = memoShapes({ ...design, style }, words, null, 'duplicate');
        const written = shapes.flatMap((shape) => shape.kind === 'text' ? [shape.text] : []);
        for (const value of ['ডেমো স্টোর', 'স্টেশনারি', 'রহিম', 'সদর', 'মোবাইল: 01700-000000', 'ফেরত নেই', 'ক্যাশ মেমো (অনুলিপি)', 'ক্রমিক:']) {
            assert.ok(written.includes(value), `${style} leaves out ${value}`);
        }
        // Each colour used is white or a shade of the chosen blue, never a second ink.
        for (const color of shapes.flatMap((shape) => 'fill' in shape ? [shape.fill, 'stroke' in shape ? shape.stroke : undefined] : 'color' in shape ? [shape.color] : 'stroke' in shape ? [shape.stroke] : [])) {
            if (color && color !== '#ffffff') {
                const [red, green, blue] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
                assert.ok(red < green && green < blue, `${style} prints in another colour: ${color}`);
            }
        }
    }
});

test('the choices change what is printed', () => {
    const written = (patch: Partial<MemoDesign>) => memoShapes({ ...design, ...patch }, words, null, 'original')
        .filter((shape) => shape.kind === 'text').map((shape) => shape.text);
    assert.ok(written({}).includes('দর') && written({}).includes('মোট') && written({}).includes('কথায়:'));
    assert.ok(!written({ rate: false }).includes('দর'));
    assert.ok(!written({ kind: 'challan' }).includes('মোট') && !written({ kind: 'challan' }).includes('টাকা'));
    assert.ok(!written({ kind: 'receipt' }).includes('বিবরণ'));
    assert.ok(memoShapes(design, words, null, 'duplicate').some((shape) => shape.kind === 'text' && shape.text === 'ক্যাশ মেমো (অনুলিপি)'));
});

test('leaves lie on their sheet without covering each other', () => {
    for (const size of ['a5', 'a6', 'demy8'] as const) {
        const { sheet, columns, rows } = memoSizes[size];
        const places = memoPlaces(size);
        assert.equal(places.length, columns * rows);
        for (const [index, box] of places.entries()) {
            assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= sheet.width && box.y + box.height <= sheet.height, `${size} leaf off the sheet`);
            for (const other of places.slice(index + 1)) {
                assert.ok(other.x >= box.x + box.width - 0.01 || other.y >= box.y + box.height - 0.01, `${size} leaves cover each other`);
            }
        }
    }
});

test('numbers run down each stack after cutting', () => {
    const plan = memoPlan('a5', 5, 100, 1, 2);
    assert.deepEqual(plan, { total: 500, first: 1, last: 500, perSheet: 2, sheetsPerCopy: 250, sheets: 500 });
    assert.equal(serialAt(plan, 0, 0), 1);
    assert.equal(serialAt(plan, 0, 1), 251);
    assert.equal(serialAt(plan, 249, 1), 500);

    const odd = memoPlan('a6', 1, 10, 101, 1);
    const printed = Array.from({ length: odd.sheetsPerCopy }, (_, sheet) => [0, 1, 2, 3].map((place) => serialAt(odd, sheet, place))).flat();
    assert.deepEqual(printed.filter((value) => value !== null).sort(), [101, 102, 103, 104, 105, 106, 107, 108, 109, 110]);
    assert.equal(serialText(7), '0007');
});
