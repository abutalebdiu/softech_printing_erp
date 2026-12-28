import assert from 'node:assert/strict';
import test from 'node:test';
import { billTotal, lineTotal, poisha, wholeCount } from './billMath.ts';

test('an amount is read in whole poisha, in either kind of digits', () => {
    assert.equal(poisha('5'), 500n);
    assert.equal(poisha('12.5'), 1250n);
    assert.equal(poisha('১২.৫০'), 1250n);
    assert.equal(poisha('0'), 0n);
    for (const text of ['', '.5', '5.', '1.234', '-1', '1,200', 'abc']) assert.equal(poisha(text), null, text);
});

test('a quantity is a whole number from one', () => {
    assert.equal(wholeCount('৩'), 3n);
    assert.equal(wholeCount('999999'), 999999n);
    for (const text of ['', '0', '03', '1.5', '1000000']) assert.equal(wholeCount(text), null, text);
});

test('the total is unknown until every line can be worked out', () => {
    assert.equal(lineTotal('৩', '২.৫০'), 750n);
    assert.equal(billTotal([{ quantity: '3', price: '2.50' }, { quantity: '1', price: '10' }]), 1750n);
    assert.equal(billTotal([{ quantity: '3', price: '2.50' }, { quantity: '', price: '10' }]), null);
    assert.equal(billTotal([]), null);
});
