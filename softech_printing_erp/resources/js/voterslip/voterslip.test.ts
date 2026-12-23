import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    addDays, addToBatch, areasOf, centres, checkRows, daysUntil, guessColumns, latestExpiry, LAYOUTS, LIMITS, lookup, PAPER, parseDelimited, partsOf,
    PER_SHEET_CHOICES, readTable, sampleCsv, sampleVoters, slipContent, slotOf, toBanglaDigits, toLatinDigits, votersAt, withCentres, type Mapping, type Voter,
} from './model.ts';
import { destroy, isExpired, memoryStore, open, readMeta, seal, VaultError } from './vault.ts';

// Every name and number in this file is invented. The tests never read a real voter list.
const mapping: Mapping = { serial: 0, name: 1, voterNo: 2, centre: 3, area: 4 };
const fast = 1000;

test('digits convert both ways and leave other text alone', () => {
    assert.equal(toLatinDigits('০১২৩৪৫৬৭৮৯ abc'), '0123456789 abc');
    assert.equal(toBanglaDigits('0123456789 abc'), '০১২৩৪৫৬৭৮৯ abc');
    assert.equal(toBanglaDigits(toLatinDigits('৯৯৯৯৯০০০০১')), '৯৯৯৯৯০০০০১');
});

test('delimited text handles quotes, tabs, semicolons, blank lines and a byte-order mark', () => {
    assert.deepEqual(parseDelimited('a,b,c\r\n1,"x, y",3\n\n4,"say ""hi""",6'), [['a', 'b', 'c'], ['1', 'x, y', '3'], ['4', 'say "hi"', '6']]);
    assert.deepEqual(parseDelimited('\ufeffa\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
    assert.deepEqual(parseDelimited('a;b\n1;2'), [['a', 'b'], ['1', '2']]);
    assert.deepEqual(parseDelimited('"multi\nline",2\n3,4'), [['multi\nline', '2'], ['3', '4']]);
    assert.deepEqual(parseDelimited(''), []);
});

test('headings in either language are matched to fields, and a person can still change them', () => {
    assert.deepEqual(guessColumns(['Serial No', 'Name', 'Voter_No', 'Polling Centre', 'Area']), { serial: 0, name: 1, voterNo: 2, centre: 3, area: 4 });
    assert.deepEqual(guessColumns(['ক্রমিক নং', 'নাম', 'ভোটার নম্বর', 'ভোট কেন্দ্র', 'ওয়ার্ড']), { serial: 0, name: 1, voterNo: 2, centre: 3, area: 4 });
    assert.deepEqual(guessColumns(['x', 'y']), {});

    const withHeading = readTable(sampleCsv());
    assert.deepEqual(withHeading.header, ['serial', 'name', 'voter_no', 'centre', 'area']);
    assert.equal(withHeading.rows.length, 6);
    assert.deepEqual(withHeading.mapping, mapping);

    const without = readTable('1,Test One,9999900001,Centre A,Ward 1\n2,Test Two,9999900002,Centre A,Ward 1');
    assert.equal(without.header, null);
    assert.equal(without.rows.length, 2);
    assert.deepEqual(without.mapping, {});
    assert.equal(without.columns, 5);
});

test('good rows are kept with Bangla digits turned into Latin ones', () => {
    const result = checkRows([['১', 'নমুনা এক', '৯৯৯৯৯০০০০১', 'কেন্দ্র ক', 'ওয়ার্ড ১']], mapping);
    assert.deepEqual(result.voters, [{ serial: '1', name: 'নমুনা এক', voterNo: '9999900001', centre: 'কেন্দ্র ক', area: 'ওয়ার্ড ১' }]);
    assert.equal(result.issues.length, 0);
});

test('every bad row is left out and counted by its reason, and nothing is repaired', () => {
    const rows = [
        ['1', 'Ok One', '9999900001', 'Centre A', 'Ward 1'],
        ['2', '', '9999900002', 'Centre A', 'Ward 1'],
        ['3', 'No Number', '', 'Centre A', 'Ward 1'],
        ['4', 'Short Number', '123', 'Centre A', 'Ward 1'],
        ['5', 'Letters In Number', '99999X0005', 'Centre A', 'Ward 1'],
        ['x', 'Bad Serial', '9999900006', 'Centre A', 'Ward 1'],
        ['7', 'No Centre', '9999900007', '', 'Ward 1'],
        ['8', 'N'.repeat(LIMITS.name + 1), '9999900008', 'Centre A', 'Ward 1'],
        ['9', 'Same Number Again', '9999900001', 'Centre A', 'Ward 1'],
        ['10', 'Ok Two', '9999900010', 'Centre A', ''],
    ];
    const result = checkRows(rows, mapping, 2);

    assert.deepEqual(result.voters.map((voter) => voter.name), ['Ok One', 'Ok Two']);
    assert.deepEqual(result.counts, { missingName: 1, missingNumber: 1, badNumber: 2, badSerial: 1, missingCentre: 1, brokenText: 0, tooLong: 1, duplicateNumber: 1 });
    assert.deepEqual(result.issues.map((issue) => [issue.line, issue.code]), [
        [3, 'missingName'], [4, 'missingNumber'], [5, 'badNumber'], [6, 'badNumber'], [7, 'badSerial'], [8, 'missingCentre'], [9, 'tooLong'], [10, 'duplicateNumber'],
    ]);
    assert.equal(result.rowsRead, 10);
});

test('the first of two rows with one voter number is the one kept', () => {
    const result = checkRows([['1', 'First', '9999900001', 'A', ''], ['2', 'Second', '9999900001', 'B', '']], mapping);
    assert.deepEqual(result.voters.map((voter) => voter.name), ['First']);
    assert.equal(result.counts.duplicateNumber, 1);
});

test('a voter number needs digits only and the length the layout allows, and a serial may be missing', () => {
    const at = (number: string) => checkRows([['', 'Name', number, 'A', '']], mapping).voters.length;
    assert.equal(at('1'.repeat(LIMITS.voterNo.min - 1)), 0);
    assert.equal(at('1'.repeat(LIMITS.voterNo.min)), 1);
    assert.equal(at('1'.repeat(LIMITS.voterNo.max)), 1);
    assert.equal(at('1'.repeat(LIMITS.voterNo.max + 1)), 0);
    assert.equal(at('99 999 00001'), 1, 'spaces inside a number are dropped');
    assert.equal(at('9999-900001'), 0);
});

test('an unmapped optional column leaves that field blank and an unmapped required column rejects every row', () => {
    const noSerialOrArea = checkRows([['x', 'Name', '9999900001', 'A', 'W']], { name: 1, voterNo: 2, centre: 3 });
    assert.equal(noSerialOrArea.voters[0].serial, '');
    assert.equal(noSerialOrArea.voters[0].area, '');
    const noName = checkRows([['1', 'Name', '9999900001', 'A', 'W']], { voterNo: 2, centre: 3 });
    assert.equal(noName.voters.length, 0);
    assert.equal(noName.counts.missingName, 1);
});

test('a list over the row limit is refused whole and a full list is accepted', () => {
    const row = ['1', 'N', '9999900001', 'A', ''];
    assert.equal(checkRows(Array(LIMITS.rows + 1).fill(row), mapping).tooMany, true);
    assert.equal(checkRows(Array(LIMITS.rows + 1).fill(row), mapping).voters.length, 0);
    assert.equal(checkRows([row], mapping).tooMany, false);
});

test('only the first fifty problems are listed but all are counted', () => {
    const result = checkRows(Array.from({ length: 80 }, () => ['1', '', '9999900001', 'A', '']), mapping);
    assert.equal(result.issues.length, LIMITS.shown);
    assert.equal(result.counts.missingName, 80);
});

test('the centres and areas come from the list with their voter counts', () => {
    const places = centres(sampleVoters(6));
    assert.deepEqual(places, [
        { centre: 'নমুনা কেন্দ্র ক', area: 'নমুনা ওয়ার্ড ১', count: 3 },
        { centre: 'নমুনা কেন্দ্র খ', area: 'নমুনা ওয়ার্ড ২', count: 3 },
    ]);
});

test('sample data is invented, in the right layout and free of repeats', () => {
    const voters = sampleVoters(40);
    assert.equal(new Set(voters.map((voter) => voter.voterNo)).size, 40);
    assert.ok(voters.every((voter) => voter.voterNo.startsWith('99999') && voter.name.startsWith('নমুনা')));
    const checked = checkRows(readTable(sampleCsv()).rows, mapping);
    assert.equal(checked.voters.length, 6);
    assert.equal(checked.issues.length, 0);
});

test('a voter number needs six digits to answer and a name needs three letters', () => {
    const voters = sampleVoters(30);
    assert.deepEqual(lookup(voters, '', null), { kind: 'idle' });
    assert.deepEqual(lookup(voters, 'ন', null), { kind: 'short' });
    assert.deepEqual(lookup(voters, 'নম', null), { kind: 'short' });
    const byNumber = lookup(voters, '9999900007', null);
    assert.equal(byNumber.kind === 'found' && byNumber.voters.length, 1);
    const byBanglaDigits = lookup(voters, '৯৯৯৯৯০০০০৭', null);
    assert.deepEqual(byBanglaDigits, byNumber);
    const prefix = lookup(voters, '999990000', null);
    assert.ok(prefix.kind === 'found' && prefix.voters.length === 9 && !prefix.more);
});

test('a short number is a serial inside one chosen centre and is refused without a centre', () => {
    const voters = sampleVoters(30);
    assert.deepEqual(lookup(voters, '3', null), { kind: 'needCentre' });
    const found = lookup(voters, '3', 'নমুনা কেন্দ্র খ');
    assert.ok(found.kind === 'found' && found.voters.length === 1 && found.voters[0].centre === 'নমুনা কেন্দ্র খ' && found.voters[0].serial === '3');
    const none = lookup(voters, '99', 'নমুনা কেন্দ্র খ');
    assert.ok(none.kind === 'found' && none.voters.length === 0);
});

test('a search never returns more than ten and says when it held back the rest', () => {
    const voters = sampleVoters(100);
    const many = lookup(voters, 'নমুনা ভোটার', null);
    assert.ok(many.kind === 'found');
    assert.equal(many.voters.length, LIMITS.results);
    assert.equal(many.more, true);
    const exactly = lookup(sampleVoters(10), 'নমুনা ভোটার', null);
    assert.ok(exactly.kind === 'found' && exactly.voters.length === 10 && exactly.more === false);
    const wideNumber = lookup(voters, '99999', null);
    assert.deepEqual(wideNumber, { kind: 'needCentre' }, 'five digits is a serial, not a way to list everyone');
});

test('a chosen centre narrows every kind of search', () => {
    const voters = sampleVoters(100);
    const result = lookup(voters, 'নমুনা ভোটার', 'নমুনা কেন্দ্র ক');
    assert.ok(result.kind === 'found' && result.voters.every((voter) => voter.centre === 'নমুনা কেন্দ্র ক'));
    const byNumber = lookup(voters, '9999900002', 'নমুনা কেন্দ্র ক');
    assert.ok(byNumber.kind === 'found' && byNumber.voters.length === 0, 'voter 2 is in the other centre');
});

test('names match in any letter case and ignore the surrounding spaces', () => {
    const voters = [{ serial: '1', name: 'Test Voter', voterNo: '9999900001', centre: 'A', area: '' }];
    for (const query of ['test voter', '  TEST   voter ', 'VOTER']) {
        const result = lookup(voters, query, null);
        assert.ok(result.kind === 'found' && result.voters.length === 1, query);
    }
});

test('a batch holds a voter once and stops at five hundred', () => {
    const voters = sampleVoters(LIMITS.batch + 20);
    let batch = addToBatch([], voters[0]);
    assert.equal(addToBatch(batch, voters[0]).length, 1);
    for (const voter of voters) batch = addToBatch(batch, voter);
    assert.equal(batch.length, LIMITS.batch);
    assert.equal(addToBatch(batch, voters[LIMITS.batch + 1]), batch);
});

test('the last day to keep a list is the sooner of the approved days and the end of the authorization', () => {
    assert.equal(addDays('2026-12-30', 3), '2027-01-02');
    assert.equal(daysUntil('2027-01-02', '2026-12-30'), 3);
    assert.equal(daysUntil('2026-12-20', '2026-12-30'), -10);
    assert.equal(latestExpiry('2026-12-23', '2027-03-01', 30), '2027-01-22');
    assert.equal(latestExpiry('2026-12-23', '2026-12-25', 30), '2026-12-25');
    assert.equal(latestExpiry('2026-12-23', '2026-12-23', 30), '2026-12-23');
});

test('a slip carries only the neutral fields, in the chosen language and digits, and drops blank ones', () => {
    const voter = { serial: '12', name: 'নমুনা ভোটার ০১২', voterNo: '9999900012', centre: 'নমুনা কেন্দ্র ক', area: '' };
    const bn = slipContent(voter, 'bn', 'নমুনা নির্বাচন', '২০৯৯-০১-০১');
    assert.equal(bn.heading, 'ভোটার স্লিপ');
    assert.equal(bn.subheading, 'নমুনা নির্বাচন');
    assert.deepEqual(bn.rows.map((row) => [row.label, row.value]), [
        ['ক্রমিক নং', '১২'], ['নাম', 'নমুনা ভোটার ০১২'], ['ভোটার নম্বর', '৯৯৯৯৯০০০১২'], ['ভোট কেন্দ্র', 'নমুনা কেন্দ্র ক'], ['তারিখ', '২০৯৯-০১-০১'],
    ]);
    const en = slipContent({ ...voter, serial: '', name: 'Test Voter' }, 'en', 'Test Election', '');
    assert.deepEqual(en.rows.map((row) => row.label), ['Name', 'Voter number', 'Polling centre']);
    assert.equal(en.rows[1].value, '9999900012');
    const text = JSON.stringify([bn, en]).toLowerCase();
    for (const word of ['party', 'candidate', 'symbol', 'vote for', 'দল', 'প্রার্থী', 'প্রতীক', 'photo', 'ছবি']) {
        assert.ok(!text.includes(word), word + ' must not appear on a slip');
    }
});

test('four, six or eight slips fit on an A4 sheet inside its margins, apart from one another', () => {
    assert.deepEqual(PER_SHEET_CHOICES, [4, 6, 8]);
    for (const perSheet of PER_SHEET_CHOICES) {
        const layout = LAYOUTS[perSheet];
        assert.equal(layout.columns * layout.rows, perSheet);
        const slots = Array.from({ length: perSheet }, (_, index) => slotOf(index, perSheet));
        for (const slot of slots) {
            assert.ok(slot.x >= 10 && slot.y >= 10, perSheet + ' per sheet: too near the edge');
            assert.ok(slot.x + slot.width <= PAPER.width - 10 && slot.y + slot.height <= PAPER.height - 10, perSheet + ' per sheet: past the margin');
            assert.deepEqual([slot.width, slot.height], [layout.width, layout.height]);
        }
        for (const [i, a] of slots.entries()) {
            for (const b of slots.slice(i + 1)) {
                const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
                assert.ok(apart, perSheet + ' per sheet: slips overlap');
            }
        }
        assert.deepEqual(slotOf(perSheet, perSheet), slotOf(0, perSheet), 'the next sheet starts again at the first place');
    }
    assert.deepEqual(slotOf(3), slotOf(3, 8), 'eight to a sheet is still the default');
    assert.ok(LAYOUTS[4].width * LAYOUTS[4].height > LAYOUTS[6].width * LAYOUTS[6].height && LAYOUTS[6].width * LAYOUTS[6].height > LAYOUTS[8].width * LAYOUTS[8].height, 'fewer to a sheet means bigger slips');
});

test('the voters of one place come out in serial order and are cut into batches of at most 500', () => {
    const voters: Voter[] = [
        { serial: '10', name: 'নমুনা ক', voterNo: '9999900010', centre: 'নমুনা কেন্দ্র ক', area: 'নমুনা ওয়ার্ড ১' },
        { serial: '', name: 'নমুনা খ', voterNo: '9999900011', centre: 'নমুনা কেন্দ্র ক', area: 'নমুনা ওয়ার্ড ১' },
        { serial: '002', name: 'নমুনা গ', voterNo: '9999900012', centre: 'নমুনা কেন্দ্র ক', area: 'নমুনা ওয়ার্ড ১' },
        { serial: '1', name: 'নমুনা ঘ', voterNo: '9999900013', centre: 'নমুনা কেন্দ্র খ', area: 'নমুনা ওয়ার্ড ১' },
        { serial: '1', name: 'নমুনা ঙ', voterNo: '9999900014', centre: 'নমুনা কেন্দ্র ক', area: 'নমুনা ওয়ার্ড ২' },
    ];
    assert.deepEqual(votersAt(voters, 'নমুনা ওয়ার্ড ১', 'নমুনা কেন্দ্র ক').map((voter) => voter.voterNo), ['9999900012', '9999900010', '9999900011']);
    assert.deepEqual(votersAt(voters, 'নমুনা ওয়ার্ড ১', 'অন্য কেন্দ্র'), []);
    assert.deepEqual(votersAt(voters, 'নমুনা ওয়ার্ড ২', 'নমুনা কেন্দ্র খ'), [], 'a place needs both its area and its centre');

    const many = sampleVoters(1203);
    const parts = partsOf(many);
    assert.deepEqual(parts.map((part) => part.length), [500, 500, 203]);
    assert.deepEqual(parts.flat(), many, 'nobody is lost or repeated between parts');
    assert.deepEqual(partsOf([]), []);
    assert.deepEqual(partsOf(many.slice(0, 500)).map((part) => part.length), [500]);
});

test('the areas of a list are found once each, and a centre typed for an area is added to its rows', () => {
    const rows = [['1', 'নমুনা ক', '9999900001', 'নমুনা এলাকা ক'], ['2', 'নমুনা খ', '9999900002', 'নমুনা এলাকা খ'], ['3', 'নমুনা গ', '9999900003', 'নমুনা এলাকা ক']];
    assert.deepEqual(areasOf(rows, 3), ['নমুনা এলাকা ক', 'নমুনা এলাকা খ']);
    const withCentre = withCentres(rows, 3, { 'নমুনা এলাকা ক': 'নমুনা কেন্দ্র ১' });
    assert.deepEqual(withCentre.map((row) => row[4]), ['নমুনা কেন্দ্র ১', '', 'নমুনা কেন্দ্র ১']);
    assert.equal(rows[0].length, 4, 'the rows given are not changed');
    const checked = checkRows(withCentre, { serial: 0, name: 1, voterNo: 2, area: 3, centre: 4 });
    assert.equal(checked.voters.length, 2);
    assert.equal(checked.counts.missingCentre, 1, 'an area with no centre typed is counted, not guessed');
});

test('a stored list comes back whole with the right passphrase and its details stay readable without it', async () => {
    const store = memoryStore();
    const voters = sampleVoters(2500);
    const meta = await seal(store, voters, 'a long synthetic passphrase', '2099-01-31', new Date('2099-01-01T00:00:00Z'), fast);

    assert.equal(meta.chunks, 3);
    assert.equal(meta.rows, 2500);
    assert.deepEqual(await open(store, 'a long synthetic passphrase'), voters);
    const stored = await readMeta(store);
    assert.equal(stored?.expiresOn, '2099-01-31');
    assert.equal(stored?.rows, 2500);
    assert.equal(isExpired(stored!, '2099-01-31'), false);
    assert.equal(isExpired(stored!, '2099-02-01'), true);
});

test('the stored bytes hold no readable voter data', async () => {
    const store = memoryStore();
    const voters = sampleVoters(50);
    await seal(store, voters, 'a long synthetic passphrase', '2099-01-31', new Date(), fast);
    const entries = [await store.read('meta'), await store.read('chunk-0')];
    const dump = JSON.stringify(entries, (_key, value) => (value instanceof ArrayBuffer ? Array.from(new Uint8Array(value)) : value));
    const raw = Buffer.concat(entries.flatMap((entry) => (entry as { data?: ArrayBuffer }).data ? [Buffer.from((entry as { data: ArrayBuffer }).data)] : [Buffer.from((entry as { check: { data: ArrayBuffer } }).check.data)])).toString('utf8');

    for (const voter of voters.slice(0, 5)) {
        assert.ok(!raw.includes(voter.voterNo) && !raw.includes(voter.name));
        assert.ok(!dump.includes(voter.voterNo) && !dump.includes(voter.name));
    }
    assert.ok(!dump.includes('passphrase'));
});

test('a wrong passphrase is refused and tells nothing else', async () => {
    const store = memoryStore();
    await seal(store, sampleVoters(5), 'the right passphrase', '2099-01-31', new Date(), fast);
    await assert.rejects(open(store, 'the wrong passphrase'), (error) => error instanceof VaultError && error.code === 'wrongPassphrase');
    await assert.rejects(open(store, ''), (error) => error instanceof VaultError && error.code === 'wrongPassphrase');
    assert.equal((await open(store, 'the right passphrase')).length, 5);
});

test('a changed, swapped or missing piece is reported as damaged, not read', async () => {
    const make = async () => {
        const store = memoryStore();
        await seal(store, sampleVoters(2200), 'the right passphrase', '2099-01-31', new Date(), fast);

        return store;
    };
    const damaged = (error: unknown) => error instanceof VaultError && error.code === 'damaged';

    const flipped = await make();
    const chunk = (await flipped.read('chunk-1')) as { iv: Uint8Array; data: ArrayBuffer };
    new Uint8Array(chunk.data)[3] ^= 1;
    await assert.rejects(open(flipped, 'the right passphrase'), damaged);

    const swapped = await make();
    const [first, second] = [await swapped.read('chunk-0'), await swapped.read('chunk-1')];
    await swapped.write([['chunk-0', second], ['chunk-1', first]]);
    await assert.rejects(open(swapped, 'the right passphrase'), damaged);

    const truncated = await make();
    const meta = (await truncated.read('meta')) as { chunks: number };
    meta.chunks = 2;
    await assert.rejects(open(truncated, 'the right passphrase'), damaged);

    const missing = await make();
    await missing.write([['chunk-2', undefined]]);
    await assert.rejects(open(missing, 'the right passphrase'), damaged);
});

test('two lists sealed with one passphrase use different salts and different bytes', async () => {
    const a = memoryStore();
    const b = memoryStore();
    const voters = sampleVoters(3);
    const [first, second] = [await seal(a, voters, 'one shared passphrase', '2099-01-31', new Date(), fast), await seal(b, voters, 'one shared passphrase', '2099-01-31', new Date(), fast)];

    assert.notDeepEqual(first.salt, second.salt);
    assert.notDeepEqual(Buffer.from(((await a.read('chunk-0')) as { data: ArrayBuffer }).data), Buffer.from(((await b.read('chunk-0')) as { data: ArrayBuffer }).data));
});

test('sealing again replaces the old list and deleting removes everything and checks that it is gone', async () => {
    const store = memoryStore();
    await seal(store, sampleVoters(2200), 'first passphrase', '2099-01-31', new Date(), fast);
    await seal(store, sampleVoters(3), 'second passphrase', '2099-02-01', new Date(), fast);
    assert.equal(await store.read('chunk-1'), undefined, 'a chunk of the old list must not survive');
    assert.equal((await open(store, 'second passphrase')).length, 3);
    await assert.rejects(open(store, 'first passphrase'), (error) => error instanceof VaultError && error.code === 'wrongPassphrase');

    await destroy(store);
    assert.equal(await store.exists(), false);
    assert.equal(await readMeta(store), null);
    await assert.rejects(open(store, 'second passphrase'), (error) => error instanceof VaultError && error.code === 'damaged');
});

test('deleting reports failure when the store still holds something', async () => {
    const stubborn = { ...memoryStore(), destroy: async () => undefined, exists: async () => true };
    await assert.rejects(destroy(stubborn), (error) => error instanceof VaultError && error.code === 'notDeleted');
});
