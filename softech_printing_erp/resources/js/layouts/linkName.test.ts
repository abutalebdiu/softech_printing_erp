import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkName } from './linkName.ts';

test('a link name keeps only small letters, numbers and single hyphens', () => {
    assert.equal(linkName('  Jaman Studio & Print!! '), 'jaman-studio-print');
    assert.equal(linkName('জামান'), '');
});
