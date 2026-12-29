import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearPaper, freeSpot, moved, newItem } from './items.ts';

test('an item starts in the middle and cannot be moved off the page', () => {
    const item = newItem(1, 'sign', 0, 'রহিম');
    assert.equal(item.size, 24);
    assert.deepEqual([moved(item, -1, 2).x, moved(item, -1, 2).y], [0, 0.99]);
});

test('a new item does not hide one already there', () => {
    const first = newItem(1, 'text', 0, 'ক');
    const second = freeSpot([first], newItem(2, 'date', 0, 'খ'));
    const third = freeSpot([first, second], newItem(3, 'check', 0, 'গ'));
    assert.ok(second.y > first.y && third.y > second.y);
    assert.equal(freeSpot([first], newItem(4, 'text', 1, 'ঘ')).y, first.y);
});

test('grey paper turns see-through and the ink keeps its colour', () => {
    // A 4 × 3 picture of greyish paper with two red dots in the middle row.
    const rgba = new Uint8ClampedArray(4 * 3 * 4);
    for (let index = 0; index < 12; index++) rgba.set([200, 200, 198, 255], index * 4);
    for (const index of [5, 6]) rgba.set([190, 20, 20, 255], index * 4);

    assert.deepEqual(clearPaper(rgba, 4, 3), { x: 1, y: 1, width: 2, height: 1 });
    assert.equal(rgba[3], 0);
    assert.equal(rgba[5 * 4 + 3], 255);
    assert.equal(rgba[5 * 4], 190);
});

test('a blank page has no ink', () => {
    const rgba = new Uint8ClampedArray(16).fill(255);
    assert.equal(clearPaper(rgba, 2, 2), null);
});
