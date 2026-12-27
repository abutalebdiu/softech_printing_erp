import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countText, toAsciiDigits } from './digits.ts';

test('Bangla digits read the same as ASCII digits', () => {
    assert.equal(toAsciiDigits('১২.৫'), '12.5');
    assert.equal(countText('৩'), '3');
    assert.equal(countText(' 03 '), '3');
    assert.equal(countText('৩'), countText('3'));
});

test('what is not a whole number is left as typed', () => {
    assert.equal(countText(''), '');
    assert.equal(countText('2.5'), '2.5');
    assert.equal(countText('abc'), 'abc');
});
