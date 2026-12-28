import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findHeads, frameHead, headGuide, rotateMask } from './framing.ts';
import { cropFrame, photoSizes } from './geometry.ts';

const width = 100;
const height = 100;
type Box = [left: number, top: number, right: number, bottom: number];

/** Masks with rectangles painted in: the person (not background) and the face skin. */
function masks(person: Box[], face: Box[]) {
    const paint = (mask: Float32Array, boxes: Box[], value: number) => boxes.forEach(([left, top, right, bottom]) => {
        for (let y = top; y < bottom; y++) mask.fill(value, y * width + left, y * width + right);
    });
    const background = new Float32Array(width * height).fill(1);
    const faceSkin = new Float32Array(width * height);
    paint(background, person, 0);
    paint(faceSkin, face, 1);

    return [background, faceSkin, width, height] as const;
}

test('the head runs from the top of the hair to the bottom of the face, not down the neck', () => {
    const found = findHeads(...masks([[35, 10, 65, 60], [45, 60, 55, 70], [15, 70, 85, 100]], [[40, 25, 60, 55]]));
    assert.deepEqual(found, { head: { top: 0.1, chin: 0.55, centre: 0.5 }, faces: 1 });
});

test('a face split by glasses counts once', () => {
    const found = findHeads(...masks([[35, 10, 65, 60]], [[40, 25, 60, 34], [40, 38, 60, 55]]));
    assert.equal(found?.faces, 1);
    assert.equal(found?.head.chin, 0.55);
});

test('with several people the largest face is framed and the others are counted', () => {
    const found = findHeads(...masks([[5, 5, 25, 50], [50, 20, 90, 70]], [[8, 18, 22, 36], [58, 32, 82, 66]]));
    assert.equal(found?.faces, 2);
    assert.equal(found?.head.centre, 0.7);
    assert.equal(found?.head.top, 0.2);
});

test('no face means no head', () => {
    assert.equal(findHeads(...masks([[35, 10, 65, 60]], [])), null);
});

test('masks turn the way the photo does', () => {
    const mask = new Float32Array([1, 2, 3, 4, 5, 6]);
    const quarter = rotateMask(mask, 3, 2, 90);
    assert.deepEqual([quarter.width, quarter.height, ...quarter.data], [2, 3, 4, 1, 5, 2, 6, 3]);
    assert.deepEqual([...rotateMask(quarter.data, 2, 3, 270).data], [...mask]);
    assert.deepEqual([...rotateMask(mask, 3, 2, 180).data], [6, 5, 4, 3, 2, 1]);
});

/** Where the head lands when the photo is drawn with the framing, using the same crop arithmetic as the canvas. */
function placed(source: { width: number; height: number }, head: { top: number; chin: number; centre: number }, size: keyof typeof photoSizes) {
    const photo = photoSizes[size];
    const framing = frameHead(source, head, photo, headGuide(size, photo));
    const frame = cropFrame(source, photo, 0, framing.zoom);
    const vertical = (share: number) => photo.height / 2 + frame.maxY * framing.panY / 100 + (share - 0.5) * source.height * frame.scale;

    return {
        framing, above: vertical(head.top), head: vertical(head.chin) - vertical(head.top),
        centre: photo.width / 2 + frame.maxX * framing.panX / 100 + (head.centre - 0.5) * source.width * frame.scale,
    };
}

test('every listed size puts the head at its guide, centred', () => {
    for (const size of Object.keys(photoSizes) as (keyof typeof photoSizes)[]) {
        const result = placed({ width: 3000, height: 4000 }, { top: 0.25, chin: 0.6, centre: 0.45 }, size);
        const guide = headGuide(size, photoSizes[size]);
        assert.deepEqual(result.framing.problems, [], size);
        assert.ok(Math.abs(result.head - guide.head) < 0.5, size + ' head ' + result.head);
        assert.ok(Math.abs(result.above - guide.above) < 0.5, size + ' above ' + result.above);
        assert.ok(Math.abs(result.centre - photoSizes[size].width / 2) < 0.5, size);
    }
});

test('a photo cropped too tight is reported and not shrunk below the frame', () => {
    const { framing } = placed({ width: 1000, height: 1000 }, { top: 0.001, chin: 0.95, centre: 0.5 }, '35x45');
    assert.equal(framing.zoom, 100);
    assert.ok(framing.problems.includes('frameTight') && framing.problems.includes('frameCutTop'));
});

test('a head too small to enlarge and a head too near the edge are reported', () => {
    assert.deepEqual(placed({ width: 3000, height: 4000 }, { top: 0.4, chin: 0.5, centre: 0.5 }, '35x45').framing.problems, ['frameFar']);
    assert.deepEqual(placed({ width: 3000, height: 4000 }, { top: 0.01, chin: 0.4, centre: 0.5 }, '35x45').framing.problems, ['frameRoom']);
});
