import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dhakaDay, isFiltered, listHref, tableCopy, toggledDirection } from './table.ts';

test('a new search keeps the other filters and starts on the first page', () => {
    assert.equal(listHref('/app/jobs?status=ready&page=3', { q: 'rahim' }), '/app/jobs?status=ready&q=rahim');
    assert.equal(listHref('/app/jobs?q=old&sort=due&dir=asc', { q: 'new' }), '/app/jobs?q=new&sort=due&dir=asc');
});

test('an empty value removes the filter and a bare address stays bare', () => {
    assert.equal(listHref('/app/jobs?q=old', { q: '' }), '/app/jobs');
    assert.equal(listHref('/app/jobs?q=old&status=ready', { q: null }), '/app/jobs?status=ready');
    assert.equal(listHref('/app/invoices', {}), '/app/invoices');
});

test('words with spaces, symbols and Bangla survive the round trip', () => {
    const href = listHref('/app/jobs', { q: 'আব্দুল রহিম & co 50%' });
    assert.equal(new URLSearchParams(href.split('?')[1]).get('q'), 'আব্দুল রহিম & co 50%');
    assert.equal(listHref('/app/jobs#top', { sort: 'due' }), '/app/jobs?sort=due');
});

test('choosing a column starts it in its own direction and choosing it again reverses it', () => {
    assert.equal(toggledDirection({ sort: 'created', dir: 'desc' }, 'due', 'asc'), 'asc');
    assert.equal(toggledDirection({ sort: 'due', dir: 'asc' }, 'due', 'asc'), 'desc');
    assert.equal(toggledDirection({ sort: 'due', dir: 'desc' }, 'due', 'asc'), 'asc');
});

test('a late evening in Bangladesh belongs to that day, not the next day in UTC', () => {
    assert.equal(dhakaDay('2026-12-18T17:59:59Z'), '2026-12-18');
    assert.equal(dhakaDay('2026-12-18T18:00:00Z'), '2026-12-19');
});

test('a search or a chosen day counts as a filter, a sort does not', () => {
    const all = { q: '', sort: 'created', dir: 'desc' as const };
    assert.equal(isFiltered(all), false);
    assert.equal(isFiltered({ ...all, q: 'rahim' }), true);
    assert.equal(isFiltered({ ...all, from: '2026-12-01' }), true);
    assert.equal(isFiltered({ ...all, to: '2026-12-31' }), true);
});

test('the search and sort words exist in both languages with the same keys and placeholders', () => {
    assert.deepEqual(Object.keys(tableCopy.bn), Object.keys(tableCopy.en));
    assert.ok(tableCopy.bn.found.includes(':count') && tableCopy.en.found.includes(':count'));
    assert.ok(tableCopy.bn.total.includes(':count') && tableCopy.en.total.includes(':count'));
});
