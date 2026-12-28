import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { PREVIEW_PIXEL_LIMIT, PREVIEW_SIDE_LIMIT, previewScale, withDeadline } from './previewLimits.ts';

test('an ordinary page is drawn at the width it is shown, sharper on a dense screen but never more than twice', () => {
    assert.equal(previewScale(600, 800, 700, 1) * 600, 700);
    assert.equal(previewScale(600, 800, 700, 2) * 600, 1400);
    assert.equal(previewScale(600, 800, 700, 4) * 600, 1400);
    // A narrow phone still gets enough dots to read when enlarged.
    assert.equal(previewScale(600, 800, 320, 2) * 600, 1000);
});

test('no page size makes a canvas larger than the limits', () => {
    for (const [width, height] of [[595, 842], [14400, 14400], [10, 14400], [14400, 10], [1, 1], [100000, 100000]]) {
        const scale = previewScale(width, height, 800, 2);
        assert.ok(Math.floor(width * scale) * Math.floor(height * scale) <= PREVIEW_PIXEL_LIMIT, `${width}x${height} area`);
        assert.ok(width * scale <= PREVIEW_SIDE_LIMIT + 1e-6 && height * scale <= PREVIEW_SIDE_LIMIT + 1e-6, `${width}x${height} side`);
    }
});

test('work that never ends is given up on and stopped, and hidden time is not counted', async () => {
    mock.timers.enable({ apis: ['setInterval'] });
    try {
        let hidden = true;
        let stopped = 0;
        const result = withDeadline(new Promise<never>(() => undefined), 3, () => stopped++, () => hidden);
        const refused = assert.rejects(result, /too long/);
        mock.timers.tick(60_000);
        assert.equal(stopped, 0);
        hidden = false;
        mock.timers.tick(3000);
        await refused;
        assert.equal(stopped, 1);

        assert.equal(await withDeadline(Promise.resolve('done'), 3, () => stopped++, () => false), 'done');
        mock.timers.tick(10_000);
        assert.equal(stopped, 1);
    } finally {
        mock.timers.reset();
    }
});
