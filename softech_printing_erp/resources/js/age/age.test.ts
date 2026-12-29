import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addMonths, ageOn, parseDay, standing } from './age.ts';

const day = (value: string) => parseDay(value)!;

test('only real days are read', () => {
    assert.equal(parseDay(''), null);
    assert.equal(parseDay('2001-02-29'), null);
    assert.equal(parseDay('1999-13-01'), null);
    assert.equal(parseDay('99-01-01'), null);
    assert.ok(parseDay('2000-02-29'));
});

test('age is whole years, months and days', () => {
    assert.deepEqual(ageOn(day('1999-03-15'), day('2026-12-29')), { years: 27, months: 9, days: 14, totalMonths: 333, totalDays: 10151 });
    assert.equal(ageOn(day('2000-01-01'), day('1999-12-31')), null);
    assert.equal(ageOn(day('2000-01-01'), day('2000-01-01'))!.totalDays, 0);
});

test('a shorter month counts to its last day', () => {
    assert.equal(addMonths(day('2001-01-31'), 1).toISOString().slice(0, 10), '2001-02-28');
    assert.deepEqual(ageOn(day('2001-01-31'), day('2001-02-28')), { years: 0, months: 1, days: 0, totalMonths: 1, totalDays: 28 });
    assert.equal(ageOn(day('2000-02-29'), day('2001-02-28'))!.years, 1);
});

test('the limit day itself is still within', () => {
    const birth = day('1994-06-01');
    assert.equal(standing(birth, day('2026-06-01'), 18, 32), 'within');
    assert.equal(standing(birth, day('2026-06-02'), 18, 32), 'over');
    assert.equal(standing(birth, day('2012-05-31'), 18, 32), 'under');
    assert.equal(standing(birth, day('2012-06-01'), 18, 32), 'within');
});
