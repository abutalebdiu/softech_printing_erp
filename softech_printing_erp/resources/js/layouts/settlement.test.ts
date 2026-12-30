import assert from 'node:assert/strict';
import test from 'node:test';
import { settle } from './settlement.ts';
import { typedAmount } from '../transfer/billMath.ts';

test('a short payment leaves the rest as a discount or due, as chosen', () => {
    assert.deepEqual(settle(50000n, '৪৮০', 'discount'), { paid: 48000n, discount: 2000n, due: 0n, change: 0n, short: 2000n });
    assert.deepEqual(settle(50000n, '480', 'due'), { paid: 48000n, discount: 0n, due: 2000n, change: 0n, short: 2000n });
});

test('with no money the whole bill is due, and money above the total is change', () => {
    for (const nothing of ['', '  ', '0']) {
        assert.deepEqual(settle(50000n, nothing, 'discount'), { paid: 0n, discount: 0n, due: 50000n, change: 0n, short: 0n });
    }
    assert.deepEqual(settle(48000n, '500', 'discount'), { paid: 48000n, discount: 0n, due: 0n, change: 2000n, short: 0n });
    assert.equal(settle(48000n, 'five', 'discount'), null);
});

test('a line at a typed price is worked out with a fraction of an hour', () => {
    assert.equal(typedAmount('1.5', '12.5'), 1875n);
    assert.equal(typedAmount('২', '১০'), 2000n);
    assert.equal(typedAmount('2', ''), null);
});
