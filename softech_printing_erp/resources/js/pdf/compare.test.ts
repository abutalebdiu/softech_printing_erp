import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageDiffers, pageWords, pixelDifference, wordDifference, WORD_LIMIT, type PageResult } from './compare.ts';

const words = (text: string) => text.split(' ');

test('words are read in order with Bangla letters written one way', () => {
    // The same letter as one code point (U+09DC) and as two (U+09A1 U+09BC).
    assert.deepEqual(pageWords([{ cells: [{ text: ' বা\u09DC ি ' }, { text: '500  Taka' }] }]), pageWords([{ cells: [{ text: 'বা\u09A1\u09BC ি 500 Taka' }] }]));
    assert.deepEqual(pageWords([]), []);
});

test('the words removed and added are found with their neighbours', () => {
    assert.deepEqual(wordDifference(words('a b c'), words('a b c')), { removed: 0, added: 0, changes: [] });
    assert.deepEqual(wordDifference(words('the price is 500 taka only today'), words('the price is 700 taka only today'), 2), {
        removed: 1, added: 1, changes: [{ before: ['price', 'is'], removed: ['500'], added: ['700'], after: ['taka', 'only'] }],
    });
    const two = wordDifference(words('one two three four five six'), words('zero one two three five six seven'), 1)!;
    assert.deepEqual(two.changes, [
        { before: [], removed: [], added: ['zero'], after: ['one'] },
        { before: ['three'], removed: ['four'], added: [], after: ['five'] },
        { before: ['six'], removed: [], added: ['seven'], after: [] },
    ]);
    assert.deepEqual([two.removed, two.added], [1, 2]);
    assert.equal(wordDifference([], words('new'))!.added, 1);
});

test('a differing part that is too long is not matched, but long equal pages are', () => {
    const long = Array.from({ length: WORD_LIMIT + 10 }, (_, index) => 'w' + index);
    assert.equal(wordDifference(long, long)!.changes.length, 0);
    assert.equal(wordDifference(long, ['x']), null);
});

/** A white picture with the given pixels in another colour. */
function picture(width: number, height: number, ink: [number, number, number][] = []) {
    const pixels = new Uint8ClampedArray(width * height * 4).fill(255);
    for (const [x, y, value] of ink) pixels.set([value, value, value], (y * width + x) * 4);

    return pixels;
}

const colourAt = (image: Uint8ClampedArray, width: number, x: number, y: number) => [...image.slice((y * width + x) * 4, (y * width + x) * 4 + 3)];

test('differing pixels are counted and painted by which page is darker', () => {
    const same = pixelDifference(picture(10, 5, [[2, 2, 0]]), picture(10, 5, [[2, 2, 20]]), 10, 5);
    assert.equal(same.changed, 0);

    const { changed, image } = pixelDifference(picture(10, 5, [[2, 2, 0]]), picture(10, 5, [[7, 2, 0]]), 10, 5);
    assert.equal(changed, 2);
    assert.deepEqual(colourAt(image, 10, 2, 2), [220, 38, 38]);
    assert.deepEqual(colourAt(image, 10, 1, 1), [220, 38, 38]);
    assert.deepEqual(colourAt(image, 10, 7, 2), [29, 78, 216]);
    assert.deepEqual(colourAt(image, 10, 5, 0), [255, 255, 255]);
    assert.equal(pixelDifference(picture(1, 1, [[0, 0, 0]]), picture(1, 1), 1, 1).changed, 1);
});

test('a page is the same only when nothing differs', () => {
    const same: PageResult = { number: 1, only: null, text: { removed: 0, added: 0, changes: [] }, hasText: true, changedShare: 0, sizeDiffers: false };
    assert.equal(pageDiffers(same), false);
    for (const change of [{ only: 'first' as const }, { text: null }, { text: { removed: 1, added: 0, changes: [] } }, { changedShare: 0.001 }, { sizeDiffers: true }]) {
        assert.equal(pageDiffers({ ...same, ...change }), true, JSON.stringify(change));
    }
});
