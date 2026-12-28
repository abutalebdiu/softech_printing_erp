import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchPlaces } from './places.ts';

const places = [{ id: 1, en: 'Savar', bn: 'সাভার' }, { id: 2, en: 'Mirpur', bn: 'মিরপুর' }, { id: 3, en: 'Ramna', bn: 'রমনা' }];

test('a place is found by its Bangla or English name', () => {
    assert.deepEqual(matchPlaces(places, 'mir', 'bn').map((place) => place.id), [2]);
    assert.deepEqual(matchPlaces(places, 'সাভ', 'en').map((place) => place.id), [1]);
});

test('names that start with the text come first', () => {
    assert.deepEqual(matchPlaces(places, 'r', 'en').map((place) => place.id), [3, 2, 1]);
});

test('empty text keeps every place', () => {
    assert.equal(matchPlaces(places, ' ', 'en').length, 3);
});
