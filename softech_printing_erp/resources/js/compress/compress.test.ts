import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitToLimit, outputName, savedPercent, shrunk, targetSize, wholeNumber } from './plan.ts';

/** A stand-in encoder: the size rises with the quality, like a real JPEG. */
const encoder = (sizeAt: (quality: number) => number) => {
    const calls: number[] = [];

    return { calls, encode: async (quality: number) => { calls.push(quality); return { size: sizeAt(quality), quality }; } };
};

test('the longest side is capped, the shape is kept and a picture is never enlarged', () => {
    assert.deepEqual(targetSize(4000, 3000, null), { width: 4000, height: 3000 });
    assert.deepEqual(targetSize(4000, 3000, 2000), { width: 2000, height: 1500 });
    assert.deepEqual(targetSize(3000, 4000, 2000), { width: 1500, height: 2000 }, 'a portrait picture is capped by its height');
    assert.deepEqual(targetSize(800, 600, 2000), { width: 800, height: 600 }, 'a small picture stays as it is');
    assert.deepEqual(targetSize(10000, 1, 800), { width: 800, height: 1 }, 'a thin picture never reaches zero');
    assert.deepEqual(shrunk({ width: 1000, height: 500 }), { width: 800, height: 400 });
    assert.deepEqual(shrunk({ width: 1, height: 1 }), { width: 1, height: 1 });
});

test('the highest quality under the limit is found, with few encodes', async () => {
    const { encode, calls } = encoder((quality) => quality * 1000);
    const fitted = await fitToLimit(encode, 62_500);
    assert.equal(fitted.quality, 62, 'quality 62 gives 62,000 bytes and 63 gives 63,000');
    assert.equal(fitted.fits, true);
    assert.equal(fitted.result.size, 62_000);
    assert.ok(calls.length <= 10, `${calls.length} encodes`);
    assert.equal((await fitToLimit(encoder((quality) => quality * 1000).encode, 62_000)).quality, 62, 'a result exactly at the limit fits');
});

test('a limit that quality 95 already meets keeps quality 95', async () => {
    const { encode, calls } = encoder((quality) => quality * 1000);
    const fitted = await fitToLimit(encode, 200_000);
    assert.deepEqual([fitted.quality, fitted.fits, calls.length], [95, true, 1]);
});

test('a limit that even quality 5 cannot meet is reported, not hidden', async () => {
    const { encode } = encoder((quality) => 50_000 + quality * 1000);
    const fitted = await fitToLimit(encode, 40_000);
    assert.deepEqual([fitted.quality, fitted.fits, fitted.result.size], [5, false, 55_000]);
});

test('a limit that only quality 5 meets gives quality 5', async () => {
    const { encode } = encoder((quality) => quality * 1000);
    const fitted = await fitToLimit(encode, 5_000);
    assert.deepEqual([fitted.quality, fitted.fits], [5, true]);
    const exact = await fitToLimit(encoder((quality) => quality * 1000).encode, 94_999);
    assert.equal(exact.quality, 94, 'one byte under the size of 95 gives 94');
});

test('what was saved is a whole percent and never negative', () => {
    assert.equal(savedPercent(1000, 250), 75);
    assert.equal(savedPercent(1000, 996), 0, 'less than a percent is shown as nothing');
    assert.equal(savedPercent(3_492_400, 9_500), 99, 'a file that is not empty never shows 100');
    assert.equal(savedPercent(1000, 1), 99);
    assert.equal(savedPercent(1000, 0), 100);
    assert.equal(savedPercent(1000, 1000), 0);
    assert.equal(savedPercent(1000, 1400), 0, 'a larger result saves nothing');
    assert.equal(savedPercent(0, 0), 0);
});

test('a number is read from Bangla or English digits within its range', () => {
    assert.equal(wholeNumber('200', 10, 20000), 200);
    assert.equal(wholeNumber(' ২০০ ', 10, 20000), 200);
    assert.equal(wholeNumber('9', 10, 20000), null);
    assert.equal(wholeNumber('20001', 10, 20000), null);
    assert.equal(wholeNumber('12.5', 10, 20000), null);
    assert.equal(wholeNumber('1e3', 10, 20000), null);
    assert.equal(wholeNumber('-50', 10, 20000), null);
    assert.equal(wholeNumber('', 10, 20000), null);
});

test('the saved file name is safe, short and says the size', () => {
    assert.equal(outputName('IMG 2024/05.jpeg', 1600, 1200), 'IMG-2024-05-1600x1200.jpg');
    assert.equal(outputName('ছবি.png', 800, 600), 'ছবি-800x600.jpg');
    assert.equal(outputName('...', 10, 10), 'photo-10x10.jpg');
    assert.ok(outputName('a'.repeat(200) + '.jpg', 1, 1).length <= 40 + '-1x1.jpg'.length);
});
