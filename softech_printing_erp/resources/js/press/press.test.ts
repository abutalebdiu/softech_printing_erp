import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookletSheets, nupSides } from './booklet.ts';
import { bestGrid, cutMarks, mirrored, sheetPapers } from './layout.ts';
import { pack } from './pack.ts';
import { apply, bounds, combine, ontoPage, placement, quarter } from './place.ts';
import { smallerPoster, tiling } from './poster.ts';

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 0.01, actual + ' is not near ' + expected);

test('cards are counted the way they are cut', () => {
    const id = { width: 54, height: 86 };
    assert.equal(bestGrid(sheetPapers.a4, id, { margin: 5, gap: 3 }).positions.length, 9);
    assert.equal(bestGrid(sheetPapers['12x18'], id, { margin: 5, gap: 3 }).positions.length, 25);

    const visiting = bestGrid(sheetPapers['12x18'], { width: 89, height: 51 }, { margin: 8, gap: 3, turnCard: true });
    assert.equal(visiting.columns, 3);
    assert.equal(visiting.rows, 8);
    assert.equal(visiting.cellTurned, false);

    const admit = bestGrid(sheetPapers.a4, { width: 140, height: 97 }, { margin: 5, gap: 3, turnPaper: true });
    assert.equal(admit.positions.length, 4);
    assert.ok(admit.paper.width > admit.paper.height);
});

test('a card as large as the paper gets the sheet to itself', () => {
    const certificate = bestGrid(sheetPapers.a4, { width: 297, height: 210 }, { margin: 5, gap: 3, turnPaper: true });
    assert.equal(certificate.positions.length, 1);
    assert.deepEqual(certificate.paper, { width: 297, height: 210 });
    assert.deepEqual(certificate.positions[0], { x: 0, y: 0, width: 297, height: 210 });

    assert.equal(bestGrid(sheetPapers.a4, { width: 300, height: 450 }, { margin: 5, gap: 3, turnPaper: true }).positions.length, 0);
});

test('the block of cards is in the middle and the cut marks stay outside it', () => {
    const grid = bestGrid(sheetPapers.a4, { width: 89, height: 51 }, { margin: 8, gap: 3, turnCard: true });
    const first = grid.positions[0];
    const last = grid.positions[grid.positions.length - 1];
    near(first.x, sheetPapers.a4.width - last.x - last.width);
    near(first.y, sheetPapers.a4.height - last.y - last.height);

    const marks = cutMarks(grid.positions, grid.paper, 1.5);
    assert.ok(marks.length > 0);
    for (const { from, to } of marks) {
        const outsideAcross = from.x >= last.x + last.width || to.x <= first.x;
        const outsideDown = from.y >= last.y + last.height || to.y <= first.y;
        assert.ok(outsideAcross || outsideDown, 'a mark runs across the cards');
        assert.ok(from.x >= 0 && to.x <= grid.paper.width && from.y >= 0 && to.y <= grid.paper.height);
    }
    assert.deepEqual(cutMarks([{ x: 0, y: 0, ...sheetPapers.a4 }], sheetPapers.a4), []);
    near(mirrored(first, grid.paper).x, last.x);
});

test('pictures pack in rows, turn when they must, and start a new sheet when full', () => {
    const passport = Array.from({ length: 8 }, () => ({ key: 'p', width: 40, height: 50 }));
    const options = { margin: 5, gap: 2, rotate: true };
    const one = pack(passport, sheetPapers.a4, options);
    assert.equal(one.pages.length, 1);
    assert.equal(one.pages[0].length, 8);
    for (const spot of one.pages[0]) {
        assert.ok(spot.x >= 5 && spot.x + spot.width <= 205 && spot.y >= 5 && spot.y + spot.height <= 292);
    }

    const many = pack(Array.from({ length: 30 }, () => ({ key: 'p', width: 40, height: 50 })), sheetPapers.a4, options);
    assert.equal(many.pages.length, 2);
    assert.equal(many.pages.flat().length, 30);

    const wide = pack([{ key: 'w', width: 250, height: 100 }], sheetPapers.a4, options);
    assert.equal(wide.pages[0][0].turned, true);
    assert.deepEqual(pack([{ key: 'w', width: 250, height: 100 }], sheetPapers.a4, { ...options, rotate: false }), { pages: [], left: ['w'] });

    const whole = pack([{ key: '4r', width: 101.6, height: 152.4 }], sheetPapers['4r'], options);
    assert.deepEqual([whole.pages[0][0].x, whole.pages[0][0].y], [0, 0]);
});

test('a folded booklet carries the last page beside the first', () => {
    assert.deepEqual(bookletSheets(8), [{ front: [8, 1], back: [2, 7] }, { front: [6, 3], back: [4, 5] }]);
    assert.deepEqual(bookletSheets(8, 'right')[0], { front: [1, 8], back: [7, 2] });
    assert.equal(bookletSheets(14).length, 4);
    assert.deepEqual(bookletSheets(14)[0], { front: [16, 1], back: [2, 15] });
});

test('N-up pages go across or down', () => {
    assert.deepEqual(nupSides(5, '4'), [[1, 2, 3, 4], [5, 0, 0, 0]]);
    assert.deepEqual(nupSides(4, '4', 'column'), [[1, 3, 2, 4]]);
});

test('a poster is cut into overlapping pages the better way round', () => {
    const a1 = { width: 594, height: 841 };
    const cut = tiling(a1, sheetPapers.a4, 10);
    assert.deepEqual([cut.columns, cut.rows, cut.tiles.length, cut.landscape], [4, 3, 12, false]);
    assert.equal(cut.tiles[0].label, 'A1');
    assert.equal(cut.tiles[11].label, 'C4');
    const last = cut.tiles[11];
    near(last.x + last.width, a1.width);
    near(last.y + last.height, a1.height);
    near(cut.tiles[1].x, cut.window.width - 10);

    const smaller = smallerPoster(a1, sheetPapers.a4, 10);
    assert.deepEqual(smaller, { width: 580, height: 821, pages: 9 });

    assert.equal(tiling({ width: 150, height: 200 }, sheetPapers.a4, 10).tiles.length, 1);
    assert.equal(smallerPoster({ width: 150, height: 200 }, sheetPapers.a4, 10), null);
});

test('a turned page is placed inside its frame', () => {
    const natural = { width: 100, height: 200 };
    for (const turn of [0, 90, 180, 270] as const) {
        const { matrix, drawn } = placement(natural, turn, { x: 10, y: 20, width: 300, height: 300 }, 'contain');
        const corners = [apply(matrix, 0, 0), apply(matrix, 100, 200)];
        for (const corner of corners) {
            assert.ok(corner.x >= drawn.x - 0.01 && corner.x <= drawn.x + drawn.width + 0.01);
            assert.ok(corner.y >= drawn.y - 0.01 && corner.y <= drawn.y + drawn.height + 0.01);
        }
    }
    // Turned a quarter clockwise, the bottom left corner of the page ends at the top left.
    const { matrix } = placement(natural, 90, { x: 0, y: 0, width: 200, height: 100 }, 'contain');
    assert.deepEqual(apply(matrix, 0, 0), { x: 0, y: 100 });
    assert.equal(quarter(-90), 270);
    assert.equal(quarter(450), 90);
});

test('a place seen on a turned page is found in the page itself', () => {
    const natural = { width: 100, height: 200 };
    for (const turn of [0, 90, 180, 270] as const) {
        const shown = placement(natural, turn, { x: 0, y: 0, width: turn % 180 ? 200 : 100, height: turn % 180 ? 100 : 200 }, 'contain');
        const back = combine(shown.matrix, ontoPage(natural, turn));
        const point = apply(back, 30, 70);
        near(point.x, 30);
        near(point.y, 70);
    }
    assert.deepEqual(bounds([0, 20, -10, 0, 50, 5]), { x: 40, y: 5, width: 10, height: 20 });
});
