import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shopCopy } from './copy.ts';
import { activeItem, activeSectionIcon, quickTasks, resolveMenu, shopMenu } from './menu.ts';

const everyItem = shopMenu.flatMap((section) => section.items);

test('every page is in exactly one section', () => {
    assert.equal(new Set(everyItem).size, everyItem.length);
});

test('every section and page has a name in Bangla and in English', () => {
    for (const language of ['bn', 'en'] as const) {
        for (const section of shopMenu) assert.ok(shopCopy[language].sections[section.id], `${language} section ${section.id}`);
        for (const item of everyItem) assert.ok(shopCopy[language].items[item], `${language} item ${item}`);
        for (const task of quickTasks) assert.ok(shopCopy[language].items[task.id], `${language} quick task ${task.id}`);
    }
    assert.deepEqual(Object.keys(shopCopy.bn.sections), Object.keys(shopCopy.en.sections));
    assert.deepEqual(Object.keys(shopCopy.bn.items), Object.keys(shopCopy.en.items));
});

test('the sections follow the order of the menu table in the UI specification', () => {
    const order = shopMenu.map((section) => section.id);
    assert.deepEqual(order.slice(0, 8), ['home', 'photo', 'documents', 'write', 'jobs', 'online', 'customers', 'money']);
    assert.equal(order.at(-1), 'platform');
});

test('a page without an address is hidden and a section with no page left is hidden', () => {
    const menu = resolveMenu({ today: '/app', idCopy: '/app/tools/id-copy', cvBuilder: null, voterSlip: '/app/voter-slips' });
    assert.deepEqual(menu.map((section) => section.id), ['home', 'documents', 'online']);
    assert.deepEqual(menu.find((section) => section.id === 'documents')?.items, [{ id: 'idCopy', href: '/app/tools/id-copy' }]);
    assert.deepEqual(resolveMenu({}), []);
});

test('the page that matches the address is marked, the longest match wins, and the first page only matches itself', () => {
    const menu = resolveMenu({ today: '/app', jobs: '/app/jobs', newJob: '/app/jobs/new', customers: '/app/customers' });
    assert.equal(activeItem(menu, '/app'), 'today');
    assert.equal(activeItem(menu, '/app/jobs?page=2'), 'jobs');
    assert.equal(activeItem(menu, '/app/jobs/new'), 'newJob');
    assert.equal(activeItem(menu, '/app/jobs/41'), 'jobs');
    assert.equal(activeItem(menu, '/app/customers/7/edit'), 'customers');
    assert.equal(activeItem(menu, '/app/elsewhere'), null);
});

test('the three reports are in the reports section and each marks only itself', () => {
    const menu = resolveMenu({
        today: '/app', salesReport: '/app/reports/sales', duesReport: '/app/reports/dues', incomeExpense: '/app/reports/income-expense',
    });
    assert.deepEqual(menu.find((section) => section.id === 'reports')?.items.map((item) => item.id), ['salesReport', 'duesReport', 'incomeExpense']);
    assert.equal(activeItem(menu, '/app/reports/sales?from=2026-12-01&to=2026-12-20'), 'salesReport');
    assert.equal(activeItem(menu, '/app/reports/dues'), 'duesReport');
    assert.equal(activeItem(menu, '/app/reports/income-expense'), 'incomeExpense');
});

test('a page title takes the icon of the section its page is in, and none when the page is not in the menu', () => {
    const menu = resolveMenu({ today: '/app', jobs: '/app/jobs', salesReport: '/app/reports/sales' });
    assert.equal(activeSectionIcon(menu, '/app/jobs/41'), 'clipboard');
    assert.equal(activeSectionIcon(menu, '/app/reports/sales?from=2026-12-01'), 'chart');
    assert.equal(activeSectionIcon(menu, '/app'), 'home');
    assert.equal(activeSectionIcon(menu, '/app/unknown'), null);
    assert.equal(activeSectionIcon([], '/app'), null);
});
