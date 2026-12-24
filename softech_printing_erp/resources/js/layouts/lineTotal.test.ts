import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decimalText, lineAmount, sumAmounts } from './lineTotal.ts';

test('a line is the quantity times the price in whole poisha, rounded half up', () => {
    assert.equal(lineAmount('1', '10.00'), 1000n);
    assert.equal(lineAmount('2.5', '12.50'), 3125n);
    assert.equal(lineAmount('0.333', '0.05'), 2n);
    assert.equal(lineAmount('0.1', '0.05'), 1n);
    assert.equal(lineAmount('999999.999', '9999999999999999.99') !== null, true);
});

test('Bangla digits are read and unusable quantities give nothing', () => {
    assert.equal(lineAmount('২', '10.00'), 2000n);
    assert.equal(lineAmount('১.৫', '10.00'), 1500n);
    for (const bad of ['', ' ', '0', '0.000', '-1', '1.2345', '1e3', 'abc', '1234567']) assert.equal(lineAmount(bad, '10.00'), null, bad);
});

test('a total needs every line to be usable', () => {
    assert.equal(sumAmounts([]), 0n);
    assert.equal(sumAmounts([1000n, 250n]), 1250n);
    assert.equal(sumAmounts([1000n, null]), null);
});

test('poisha are written as taka with two places', () => {
    assert.equal(decimalText(0n), '0.00');
    assert.equal(decimalText(5n), '0.05');
    assert.equal(decimalText(1250n), '12.50');
    assert.equal(decimalText(123456789n), '1234567.89');
});
