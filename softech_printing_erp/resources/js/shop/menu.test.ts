import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shopCopy } from './copy.ts';
import { activeItem, activeSectionIcon, barItems, menuWords, quickTasks, resolveMenu, searchMenu, shopMenu } from './menu.ts';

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

test('the menu can be searched by the Bangla name, the English name or another word people use', () => {
    const menu = resolveMenu({ idCopy: '/app/tools/id-copy', inventory: '/app/inventory', invoices: '/app/invoices', signatureResize: '/app/tools/signature' });
    const ids = (query: string) => searchMenu(menu, query, [shopCopy.bn, shopCopy.en]).map((item) => item.id);

    assert.deepEqual(ids('আইডি'), ['idCopy']);
    assert.deepEqual(ids('NID'), ['idCopy']);
    assert.deepEqual(ids('  signature  '), ['signatureResize']);
    assert.deepEqual(ids('স্বাক্ষর'), ['signatureResize']);
    assert.deepEqual(ids('ক্রয়'), ['inventory']);
    assert.deepEqual(ids('বাকি'), ['invoices']);
    // A section name lists its pages, and every word typed must be found.
    assert.deepEqual(ids('টাকা-পয়সা'), ['invoices', 'inventory']);
    assert.deepEqual(ids('টাকা-পয়সা stock'), ['inventory']);
    assert.deepEqual(ids(''), []);
    assert.deepEqual(ids('zzz'), []);
    // Only pages this person has an address for can be found.
    assert.deepEqual(ids('passport'), []);
});

test('the two ways of writing a Bangla letter find the same page', () => {
    const menu = resolveMenu({ inventory: '/app/inventory' });
    const found = (query: string) => searchMenu(menu, query, [shopCopy.bn, shopCopy.en]).length;

    assert.equal(found('ক্র\u09DF'), 1);
    assert.equal(found('ক্র\u09AF\u09BC'), 1);
});

test('every page has other words to be found by', () => {
    for (const item of everyItem) assert.ok(menuWords[item].trim() !== '', item);
    assert.deepEqual(Object.keys(menuWords).sort(), [...everyItem].sort());
});

test('the sections follow the order of the menu table in the UI specification', () => {
    const order = shopMenu.map((section) => section.id);
    assert.deepEqual(order.slice(0, 9), ['home', 'photo', 'documents', 'write', 'press', 'jobs', 'voter', 'customers', 'money']);
    assert.equal(order.at(-1), 'platform');
});

test('a page without an address is hidden and a section with no page left is hidden', () => {
    const menu = resolveMenu({ today: '/app', idCopy: '/app/tools/id-copy', cvBuilder: null, voterSlip: '/app/voter-slips' });
    assert.deepEqual(menu.map((section) => section.id), ['home', 'documents', 'voter']);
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

test('the phone bar holds the first four everyday tasks the person may open', () => {
    const ids = (urls: Parameters<typeof barItems>[0]) => barItems(urls).map((item) => item.id);

    assert.deepEqual(ids({ today: '/app', newJob: '/app/jobs/new', jobs: '/app/jobs', counter: '/app/counter', customers: '/app/customers' }), ['today', 'newJob', 'jobs', 'counter']);
    // Without jobs and the counter, the next allowed pages take their places.
    assert.deepEqual(ids({ today: '/app', idCopy: '/app/tools/id-copy', invoices: '/app/invoices', jobs: null }), ['today', 'invoices', 'idCopy']);
    assert.deepEqual(ids({}), []);
});

test('the platform pages are one section of the same menu and each marks only itself', () => {
    const menu = resolveMenu({
        platformHome: '/admin', platformShops: '/admin/shops', platformVoterSlips: '/admin/voter-slips', platformPlans: '/admin/plans',
    });
    assert.deepEqual(menu.map((section) => section.id), ['platform']);
    assert.equal(activeItem(menu, '/admin'), 'platformHome');
    assert.equal(activeItem(menu, '/admin/shops/studio'), 'platformShops');
    assert.equal(activeItem(menu, '/admin/shops/studio/voter-slips'), 'platformVoterSlips');
    assert.equal(activeItem(menu, '/admin/elsewhere'), null);
});

test('an account with only platform pages still has tasks in the phone bar', () => {
    const tasks = barItems({ platformHome: '/admin', platformShops: '/admin/shops', platformSupport: '/admin/support', platformBilling: '/admin/billing', platformPlans: '/admin/plans' });
    assert.deepEqual(tasks.map((task) => task.id), ['platformHome', 'platformShops', 'platformSupport', 'platformBilling']);
});

test('every short name of the phone bar is in both languages and belongs to a task of the bar', () => {
    assert.deepEqual(Object.keys(shopCopy.bn.bar), Object.keys(shopCopy.en.bar));
    for (const id of Object.keys(shopCopy.bn.bar)) assert.ok((everyItem as string[]).includes(id), id);
});
