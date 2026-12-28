import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { applyPersonMask, edgeAlpha, fitWithin, hasFace, segmentationPaths } from './mask.ts';

const file = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));
const white = (pixels: number) => new Uint8ClampedArray(pixels * 4).fill(255);
const alphas = (rgba: Uint8ClampedArray) => Array.from({ length: rgba.length / 4 }, (_, index) => rgba[index * 4 + 3]);

test('a large photo is scaled to the longest side and a small one is left alone', () => {
    assert.deepEqual(fitWithin({ width: 8000, height: 4000 }, 1024), { width: 1024, height: 512 });
    assert.deepEqual(fitWithin({ width: 300, height: 400 }, 1024), { width: 300, height: 400 });
});

test('the edge is firm away from the boundary and soft across it', () => {
    assert.equal(edgeAlpha(0), 0);
    assert.equal(edgeAlpha(0.2), 0);
    assert.equal(edgeAlpha(0.5), 0.5);
    assert.equal(edgeAlpha(0.8), 1);
    assert.ok(edgeAlpha(0.4) > 0 && edgeAlpha(0.4) < edgeAlpha(0.6));
});

test('a face is needed before anything is removed', () => {
    const share = (pixels: number, confidence: number) => Float32Array.from({ length: 1000 }, (_, index) => index < pixels ? confidence : 0);
    assert.equal(hasFace(share(0, 1)), false);
    assert.equal(hasFace(share(5, 1)), false);
    assert.equal(hasFace(share(1000, 0.4)), false);
    assert.equal(hasFace(share(100, 0.9)), true);
});

test('background becomes transparent, the person stays and colours are untouched', () => {
    const rgba = white(2);
    applyPersonMask(rgba, 2, 1, new Float32Array([1, 0]), 2, 1);
    assert.deepEqual(alphas(rgba), [0, 255]);
    assert.deepEqual([...rgba.slice(0, 3)], [255, 255, 255]);
});

test('a smaller mask is stretched over the photo with a soft step between its values', () => {
    const rgba = white(8);
    applyPersonMask(rgba, 8, 1, new Float32Array([1, 0]), 2, 1);
    const row = alphas(rgba);
    assert.equal(row[0], 0);
    assert.equal(row[7], 255);
    assert.ok(row[3] > 0 && row[4] < 255 && row[3] < row[4]);
    assert.deepEqual(row, [...row].sort((a, b) => a - b));
});

test('a pixel that was already see-through does not become solid', () => {
    const rgba = white(1);
    rgba[3] = 0;
    applyPersonMask(rgba, 1, 1, new Float32Array([0]), 1, 1);
    assert.equal(rgba[3], 0);
});

test('a mask that does not match its size is refused', () => {
    assert.throws(() => applyPersonMask(white(1), 1, 1, new Float32Array(1), 2, 2));
});

test('segmentation files are addressed under the given base, including a subdirectory, and the model is in the repository', () => {
    const paths = segmentationPaths('http://localhost/shop/public/segmentation/');
    assert.deepEqual(paths, {
        wasmPath: 'http://localhost/shop/public/segmentation/engine',
        modelPath: 'http://localhost/shop/public/segmentation/model/selfie_multiclass_256x256.tflite',
    });
    assert.ok(existsSync(file('public/segmentation' + paths.modelPath.split('/segmentation')[1])));
});

test('the installed library still has the one usage-report address that the build removes', () => {
    const bundle = readFileSync(file('node_modules/@mediapipe/tasks-vision/vision_bundle.mjs'), 'utf8');
    assert.equal(bundle.split('https://odml.pa.googleapis.com/v1/log').length, 2);
});
