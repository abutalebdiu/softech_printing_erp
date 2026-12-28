import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32, zip, zipParts } from './office.ts';
import { canvasLimits, pictureName, renderScale } from './pictures.ts';

test('pages are drawn at the asked resolution unless a canvas could not hold them', () => {
    assert.deepEqual(renderScale(595, 842, 300), { scale: 300 / 72, reduced: false });
    const huge = renderScale(2384, 3370, 300);
    assert.equal(huge.reduced, true);
    assert.ok(2384 * 3370 * huge.scale ** 2 <= canvasLimits.pixels + 1);
    const strip = renderScale(14400, 10, 96);
    assert.equal(strip.scale, canvasLimits.edge / 14400);
    assert.equal(pictureName(7, 'png'), 'page-007.png');
    assert.equal(pictureName(100, 'jpg'), 'page-100.jpg');
});

test('pictures are stored byte for byte in the ZIP', () => {
    const data = Uint8Array.from({ length: 1000 }, (_, index) => index % 256);
    const parts = zipParts([{ name: 'page-001.png', data }]);
    const whole = zip([{ name: 'page-001.png', data }]);
    assert.deepEqual(Buffer.concat(parts), Buffer.from(whole));
    const view = new DataView(whole.buffer);
    assert.equal(view.getUint32(0, true), 0x04034b50);
    assert.equal(view.getUint32(14, true), crc32(data));
    assert.equal(view.getUint32(22, true), data.length);
    assert.deepEqual(whole.subarray(30 + 'page-001.png'.length, 30 + 'page-001.png'.length + data.length), data);
});
