import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localDigits, visibleTools } from './toolSearch.ts';

const tools = [
    { name: 'পাসপোর্ট ছবি passport photo', featured: true },
    { name: 'pdf টুলস pdf tools', featured: true },
    { name: 'বাংলা টুলস bangla tools', featured: false },
];

test('nothing typed shows only the tools listed at first', () => {
    assert.deepEqual(visibleTools(tools, ''), [true, true, false]);
    assert.deepEqual(visibleTools(tools, '   '), [true, true, false]);
});

test('a tool is found by its Bangla or English name, listed at first or not', () => {
    assert.deepEqual(visibleTools(tools, 'PassPort'), [true, false, false]);
    assert.deepEqual(visibleTools(tools, ' ছবি '), [true, false, false]);
    assert.deepEqual(visibleTools(tools, 'টুলস'), [false, true, true]);
    assert.deepEqual(visibleTools(tools, 'xyz'), [false, false, false]);
});

test('the same Bangla letter typed as two code points still matches', () => {
    // ো as one code point, and as ে followed by া.
    assert.deepEqual(visibleTools([{ name: 'ক\u09CB', featured: false }], 'ক\u09C7\u09BE'), [true]);
});

test('counts are written in the digits of the language', () => {
    assert.equal(localDigits(3, 'bn'), '৩');
    assert.equal(localDigits(3, 'en'), '3');
});
