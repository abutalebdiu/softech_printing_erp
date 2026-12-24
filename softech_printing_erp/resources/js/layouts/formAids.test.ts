import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formCopy, validityMessage, type ControlState } from './formAids.ts';

const none = { valueMissing: false, typeMismatch: false, patternMismatch: false, tooLong: false, tooShort: false, rangeUnderflow: false, rangeOverflow: false, stepMismatch: false, badInput: false };
const control = (change: Partial<ControlState> & { validity?: Partial<ControlState['validity']> }): ControlState => ({
    type: 'text', tagName: 'INPUT', minLength: -1, maxLength: -1, min: '', max: '', title: '', ...change, validity: { ...none, ...change.validity },
});

test('a valid control has nothing to say', () => {
    assert.equal(validityMessage(control({}), 'bn'), null);
    assert.equal(validityMessage(control({}), 'en'), null);
});

test('a missing value is worded for the kind of control', () => {
    const missing = { valueMissing: true };
    assert.equal(validityMessage(control({ validity: missing }), 'bn'), formCopy.bn.required);
    assert.equal(validityMessage(control({ validity: missing }), 'en'), 'Fill in this field.');
    assert.equal(validityMessage(control({ type: 'checkbox', validity: missing }), 'en'), formCopy.en.requiredBox);
    assert.equal(validityMessage(control({ type: 'select-one', tagName: 'SELECT', validity: missing }), 'bn'), formCopy.bn.requiredChoice);
    assert.equal(validityMessage(control({ type: 'file', validity: missing }), 'bn'), formCopy.bn.requiredFile);
});

test('email and length problems say what is expected, with digits in the page language', () => {
    assert.equal(validityMessage(control({ type: 'email', validity: { typeMismatch: true } }), 'en'), formCopy.en.email);
    assert.equal(validityMessage(control({ type: 'password', minLength: 12, validity: { tooShort: true } }), 'en'), 'Use at least 12 characters.');
    assert.equal(validityMessage(control({ type: 'password', minLength: 12, validity: { tooShort: true } }), 'bn'), 'কমপক্ষে ১২ অক্ষর লিখুন।');
    assert.equal(validityMessage(control({ maxLength: 120, validity: { tooLong: true } }), 'bn'), 'সর্বোচ্চ ১২০ অক্ষর লেখা যায়।');
});

test('date limits are shown as dates and number limits as numbers', () => {
    assert.match(validityMessage(control({ type: 'date', max: '2026-12-24', validity: { rangeOverflow: true } }), 'en') ?? '', /^The date must be (Dec 24, 2026|24 Dec 2026) or earlier\.$/);
    assert.match(validityMessage(control({ type: 'date', min: '2026-12-24', validity: { rangeUnderflow: true } }), 'bn') ?? '', /২৪ ডিসে, ২০২৬ বা তার পরের/);
    assert.equal(validityMessage(control({ type: 'number', min: '5', validity: { rangeUnderflow: true } }), 'en'), 'The value must be at least 5.');
});

test('a pattern problem uses the field\'s own hint when it has one', () => {
    assert.equal(validityMessage(control({ title: 'Six digits', validity: { patternMismatch: true } }), 'en'), 'Six digits');
    assert.equal(validityMessage(control({ validity: { patternMismatch: true } }), 'en'), formCopy.en.pattern);
});

test('both languages have the same messages', () => {
    assert.deepEqual(Object.keys(formCopy.bn).sort(), Object.keys(formCopy.en).sort());
});
