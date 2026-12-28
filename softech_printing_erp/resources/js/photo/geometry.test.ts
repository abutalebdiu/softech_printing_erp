import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutSheet, papers, photoSizes, pixels } from './geometry.ts';

test('a 3R print fills its own paper and keeps its margins on larger paper', () => {
    const own = layoutSheet(papers['3r'], photoSizes['3r'], 4);
    assert.deepEqual([own.capacity, own.positions], [1, [{ x: 0, y: 0 }]]);
    const onFourR = layoutSheet(papers['4r'], photoSizes['3r'], 4);
    assert.equal(onFourR.positions.length, 1);
    assert.ok(onFourR.positions[0].x >= 5 && onFourR.positions[0].y >= 5);
    assert.equal(layoutSheet(papers.a4, photoSizes['3r'], 9).positions.length, 4);
    assert.deepEqual(pixels(photoSizes['3r'], 300), { width: 1050, height: 1500 });
});
