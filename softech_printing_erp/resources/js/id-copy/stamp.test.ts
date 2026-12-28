import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stampLines } from './stamp.ts';

test('the stamp says what the copy is for and the day, in the digits of the language', () => {
    assert.deepEqual(stampLines('Only for', '  opening  a bank account ', '2026-12-29', 'en'), ['Only for: opening a bank account', '29/12/2026']);
    assert.deepEqual(stampLines('শুধু এই কাজের জন্য', 'ব্যাংক হিসাব খোলা', '2026-01-05', 'bn'), ['শুধু এই কাজের জন্য: ব্যাংক হিসাব খোলা', '০৫/০১/২০২৬']);
});

test('there is no stamp without both a purpose and a date', () => {
    assert.equal(stampLines('Only for', '   ', '2026-12-29', 'en'), null);
    assert.equal(stampLines('Only for', 'a job', '', 'en'), null);
    assert.equal(stampLines('Only for', 'a job', '29/12/2026', 'en'), null);
});
