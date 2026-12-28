import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chosenPages, cleanRange, printSequence, sheetCount, typedCopies } from './printPlan.ts';

test('an empty box means every page, and a range is read in Bangla or English digits', () => {
    assert.deepEqual(chosenPages('', 3), [1, 2, 3]);
    assert.deepEqual(chosenPages('  ', 2), [1, 2]);
    assert.deepEqual(chosenPages('2', 3), [2]);
    assert.deepEqual(chosenPages('১-২, ৪', 5), [1, 2, 4]);
    // Asked for twice or out of order, a page is still printed once and in its place.
    assert.deepEqual(chosenPages('3,1-2,2', 3), [1, 2, 3]);
    // What is past the end is left out.
    assert.deepEqual(chosenPages('2-9', 3), [2, 3]);
    assert.equal(cleanRange(' ১ - ৩ , ৫ '), '1-3,5');
});

test('what cannot be read, or names no page of the file, is refused', () => {
    for (const range of ['abc', '1-', '-2', '1,,2', '0', '5-6', '3-1', '1.5']) assert.equal(chosenPages(range, 4), null, range);
});

test('a typed number of copies keeps two digits, from a Bangla or an English keyboard', () => {
    assert.equal(typedCopies('৫০'), '50');
    assert.equal(typedCopies(' 7 '), '7');
    assert.equal(typedCopies('-3.5'), '35');
    assert.equal(typedCopies('১২৩'), '12');
    assert.equal(typedCopies(''), '');
});

test('each copy starts on its own sheet', () => {
    assert.equal(sheetCount(3, 2, 1), 6);
    assert.equal(sheetCount(3, 2, 2), 4);
    assert.equal(sheetCount(4, 1, 2), 2);
});

test('copies come out one after another, with a blank back after an odd copy when both sides are printed', () => {
    const files = [{ pages: [1, 2, 3], copies: 2 }, { pages: [1], copies: 1 }];
    const text = (sides: 1 | 2) => printSequence(files, sides).map((entry) => entry === null ? '-' : `${entry.file}.${entry.page}`).join(' ');

    assert.equal(text(1), '0.1 0.2 0.3 0.1 0.2 0.3 1.1');
    assert.equal(text(2), '0.1 0.2 0.3 - 0.1 0.2 0.3 - 1.1');
});
