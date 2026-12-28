import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseRanges, placesText, splitParts } from './split.ts';

test('ranges are read with either digits, single pages and dashes', () => {
    assert.deepEqual(parseRanges('1-3, 5', 6), [[1, 2, 3], [5]]);
    assert.deepEqual(parseRanges(' ১ - ২ ,৬–৬, ', 6), [[1, 2], [6]]);
    // The same page may go into two files.
    assert.deepEqual(parseRanges('1-2,2-3', 3), [[1, 2], [2, 3]]);
});

test('ranges that cannot be read, or name no page, are refused as a whole', () => {
    for (const text of ['', ',', '0', '7', '1-7', '3-1', '1-', 'a', '1 2', '1-2-3', '1.5', '1;2']) assert.equal(parseRanges(text, 6), null, text);
    assert.equal(parseRanges('1,'.repeat(101), 6), null);
});

test('a list of places is written as runs', () => {
    assert.equal(placesText([1, 2, 3, 5, 7, 8], String), '1-3, 5, 7-8');
    assert.equal(placesText([4], String), '4');
    assert.equal(placesText([], String), '');
});

test('one file holds the ticked pages in the order of the list', () => {
    assert.deepEqual(splitParts('one', [true, false, true], null, 'selected-pages.pdf'), [{ name: 'selected-pages.pdf', places: [1, 3] }]);
    assert.deepEqual(splitParts('one', [false, false], null, 'selected-pages.pdf'), []);
});

test('each ticked page becomes a file named after its place', () => {
    assert.deepEqual(splitParts('each', [true, false, true], null, ''), [
        { name: 'page-001.pdf', places: [1] }, { name: 'page-003.pdf', places: [3] },
    ]);
});

test('a range leaves out pages without a tick, and an empty range makes no file', () => {
    assert.deepEqual(splitParts('ranges', [true, false, true, false], [[1, 2], [4], [2, 3]], ''), [
        { name: 'part-01.pdf', places: [1] }, { name: 'part-02.pdf', places: [3] },
    ]);
    assert.deepEqual(splitParts('ranges', [true], null, ''), []);
});
