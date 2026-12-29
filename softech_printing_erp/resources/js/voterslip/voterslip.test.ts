import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    brokenText, checkRows, decodeText, guessColumns, hasLongNumber, isSpreadsheet, LAYOUTS, LIMITS, NID_LENGTHS, PAPER, parseBirthDate, parseDelimited, partsOf,
    PER_SHEET_CHOICES, readTable, sampleCsv, sampleVoters, showDate, shownFields, SLIP_FIELDS, SLIP_MAX, slipContent, slotOf, sortVoters, toBanglaDigits, toLatinDigits,
    trimVoter, wrapText, type Mapping,
} from './model.ts';
import { BackupError, lockBackup, unlockBackup } from './vault.ts';

// Every name and number in this file is invented. The tests never read a real voter list.
const mapping: Mapping = { serial: 0, name: 1, voterNo: 2, area: 3 };
const fast = 1000;

test('digits convert both ways and leave other text alone', () => {
    assert.equal(toLatinDigits('০১২৩৪৫৬৭৮৯ abc'), '0123456789 abc');
    assert.equal(toBanglaDigits('0123456789 abc'), '০১২৩৪৫৬৭৮৯ abc');
    assert.equal(toBanglaDigits(toLatinDigits('৯৯৯৯৯৯৯০০০০১')), '৯৯৯৯৯৯৯০০০০১');
});

test('delimited text handles quotes, tabs, semicolons, blank lines and a byte-order mark', () => {
    assert.deepEqual(parseDelimited('a,b,c\r\n1,"x, y",3\n\n4,"say ""hi""",6'), [['a', 'b', 'c'], ['1', 'x, y', '3'], ['4', 'say "hi"', '6']]);
    assert.deepEqual(parseDelimited('\ufeffa\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
    assert.deepEqual(parseDelimited('a;b\n1;2'), [['a', 'b'], ['1', '2']]);
    assert.deepEqual(parseDelimited('"multi\nline",2\n3,4'), [['multi\nline', '2'], ['3', '4']]);
    assert.deepEqual(parseDelimited(''), []);
});

test('headings in either language are matched to fields, and a person can still change them', () => {
    assert.deepEqual(guessColumns(['Serial No', 'Name', 'Voter_No', 'Voter Area']), mapping);
    assert.deepEqual(guessColumns(['ক্রমিক নং', 'নাম', 'ভোটার নম্বর', 'ওয়ার্ড', 'জন্ম তারিখ']), { serial: 0, name: 1, voterNo: 2, area: 3, birthDate: 4 });
    assert.deepEqual(guessColumns(['নাম', 'ভোটার নম্বর', 'ভোট কেন্দ্র']), { name: 0, voterNo: 1 }, 'the centre is chosen for the whole list, not read from a file');
    assert.deepEqual(guessColumns(['x', 'y']), {});

    const withHeading = readTable(sampleCsv());
    assert.deepEqual(withHeading.header, ['serial', 'name', 'voter_no', 'birth_date', 'father', 'mother', 'address', 'area']);
    assert.equal(withHeading.rows.length, 6);
    assert.deepEqual(withHeading.mapping, { serial: 0, name: 1, voterNo: 2, birthDate: 3, father: 4, mother: 5, address: 6, area: 7 });

    const without = readTable('1,Test One,999999900001,Ward 1\n2,Test Two,999999900002,Ward 1');
    assert.equal(without.header, null);
    assert.equal(without.rows.length, 2);
    assert.deepEqual(without.mapping, {});
    assert.equal(without.columns, 4);
});

test('good rows are kept with Bangla digits turned into Latin ones', () => {
    const result = checkRows([['১', 'নমুনা এক', '৯৯৯৯৯৯৯০০০০১', 'ওয়ার্ড ১']], mapping);
    assert.deepEqual(result.voters, [{ serial: '1', name: 'নমুনা এক', voterNo: '999999900001', centre: '', area: 'ওয়ার্ড ১' }]);
    assert.equal(result.issues.length, 0);
});

test('a father, mother, address or birth date is kept when usable, and left empty and counted when not', () => {
    const columns: Mapping = { ...mapping, father: 4, mother: 5, address: 6, birthDate: 7 };
    const result = checkRows([
        ['1', 'নমুনা এক', '999999900001', 'ওয়ার্ড', 'নমুনা পিতা', 'নমুনা মাতা', 'নমুনা গ্রাম', '০৫/০২/১৯৮০'],
        ['2', 'নমুনা দুই', '999999900002', 'ওয়ার্ড', '', 'নমুনা মাতা', 'মোবাইল ০১৭০০০০০০০০', 'অজানা'],
        ['3', 'নমুনা তিন', '999999900003', 'ওয়ার্ড', 'পিতা\ufffd', 'মা'.repeat(LIMITS.mother), '', ''],
    ], columns);

    assert.equal(result.voters.length, 3, 'the voter is kept even when an extra line cannot be');
    assert.deepEqual([result.voters[0].father, result.voters[0].mother, result.voters[0].address, result.voters[0].birthDate], ['নমুনা পিতা', 'নমুনা মাতা', 'নমুনা গ্রাম', '1980-02-05']);
    assert.deepEqual(Object.keys(result.voters[1]).sort(), ['area', 'centre', 'mother', 'name', 'serial', 'voterNo']);
    assert.deepEqual(Object.keys(result.voters[2]).sort(), ['area', 'centre', 'name', 'serial', 'voterNo']);
    assert.equal(result.blanked, 2);
    assert.deepEqual(guessColumns(['নাম', 'ভোটার নম্বর', 'পিতা', 'মাতার নাম', 'ঠিকানা']), { name: 0, voterNo: 1, father: 2, mother: 3, address: 4 });
});

test('a birth date is read as day, month and year or the other way round, and only a real past day counts', () => {
    assert.equal(parseBirthDate('০১/০২/১৯৮০'), '1980-02-01');
    assert.equal(parseBirthDate('1/2/1980'), '1980-02-01');
    assert.equal(parseBirthDate('1980-2-1'), '1980-02-01');
    assert.equal(parseBirthDate('১ . ২ . ১৯৮০'), '1980-02-01');
    for (const wrong of ['', '31/02/1980', '01/13/1980', '01/01/1899', '01/01/2999', '1980', 'সোমবার']) assert.equal(parseBirthDate(wrong), '', wrong);
});

test('every bad row is left out and counted by its reason, and nothing is repaired', () => {
    const rows = [
        ['1', 'Ok One', '999999900001', 'Ward 1'],
        ['2', '', '999999900002', 'Ward 1'],
        ['3', 'No Number', '', 'Ward 1'],
        ['4', 'Short Number', '123', 'Ward 1'],
        ['5', 'Letters In Number', '99999X0005', 'Ward 1'],
        ['x', 'Bad Serial', '999999900006', 'Ward 1'],
        ['0', 'Zero Serial', '999999900007', 'Ward 1'],
        ['8', 'N'.repeat(LIMITS.name + 1), '999999900008', 'Ward 1'],
        ['9', 'Same Number Again', '999999900001', 'Ward 1'],
        ['10', 'Ok Two', '999999900010', ''],
    ];
    const result = checkRows(rows, mapping, 2);

    assert.deepEqual(result.voters.map((voter) => voter.name), ['Ok One', 'Ok Two']);
    assert.deepEqual(result.counts, { missingName: 1, missingNumber: 1, badNumber: 2, nidNumber: 0, badSerial: 2, brokenText: 0, longNumber: 0, tooLong: 1, duplicateNumber: 1 });
    assert.deepEqual(result.issues.map((issue) => [issue.line, issue.code]), [
        [3, 'missingName'], [4, 'missingNumber'], [5, 'badNumber'], [6, 'badNumber'], [7, 'badSerial'], [8, 'badSerial'], [9, 'tooLong'], [10, 'duplicateNumber'],
    ]);
    assert.equal(result.rowsRead, 10);
});

test('the first of two rows with one voter number is the one kept', () => {
    const result = checkRows([['1', 'First', '999999900001', ''], ['2', 'Second', '999999900001', '']], mapping);
    assert.deepEqual(result.voters.map((voter) => voter.name), ['First']);
    assert.equal(result.counts.duplicateNumber, 1);
});

test('a voter number needs digits only and the length the layout allows, and a serial may be missing', () => {
    const at = (number: string) => checkRows([['', 'Name', number, '']], mapping).voters.length;
    assert.equal(at('1'.repeat(LIMITS.voterNo.min - 1)), 0);
    assert.equal(at('1'.repeat(LIMITS.voterNo.min)), 1);
    assert.equal(at('1'.repeat(LIMITS.voterNo.max)), 1);
    assert.equal(at('1'.repeat(LIMITS.voterNo.max + 1)), 0);
    assert.equal(at('99 999 999 0001'), 1, 'spaces inside a number are dropped');
    assert.equal(at('9999-900001'), 0);
    assert.equal(checkRows([['০০৭', 'Name', '999999900001', '']], mapping).voters[0].serial, '7', 'a serial padded with zeros is read');
});

test('an unmapped optional column leaves that field blank and an unmapped required column rejects every row', () => {
    const noSerialOrArea = checkRows([['x', 'Name', '999999900001', 'W']], { name: 1, voterNo: 2 });
    assert.equal(noSerialOrArea.voters[0].serial, '');
    assert.equal(noSerialOrArea.voters[0].area, '');
    const noName = checkRows([['1', 'Name', '999999900001', 'W']], { voterNo: 2 });
    assert.equal(noName.voters.length, 0);
    assert.equal(noName.counts.missingName, 1);
});

test('a number as long as a national ID is never taken as a voter number', () => {
    assert.deepEqual(NID_LENGTHS, [10, 13, 17]);
    for (const length of NID_LENGTHS) {
        for (const number of ['1'.repeat(length), toBanglaDigits('1'.repeat(length))]) {
            const result = checkRows([['1', 'Name', number, '']], mapping);
            assert.equal(result.voters.length, 0, length + ' digits');
            assert.equal(result.counts.nidNumber, 1);
        }
    }
    assert.equal(checkRows([['1', 'Name', '1'.repeat(12), '']], mapping).voters.length, 1, 'a voter number has twelve digits');
    assert.equal(checkRows([['1', 'Name', '123 456 7890', '']], mapping).counts.nidNumber, 1, 'spaces do not hide it');
});

test('a row with a long number in any other box is left out, so no ID or phone number is kept with it', () => {
    const places = { serial: 0, name: 1, area: 3 } as const;
    for (const field of ['serial', 'name', 'area'] as const) {
        const row = ['1', 'Name', '999999900001', 'Ward 1'];
        row[places[field]] = field === 'serial' ? '1234567890' : row[places[field]] + ' ০১৭০০-০০০০০০';
        const result = checkRows([row], mapping);
        assert.equal(result.voters.length, 0, field);
        assert.equal(result.counts.longNumber, 1, field);
    }
    assert.equal(hasLongNumber('ওয়ার্ড ৩, ৫ নং নমুনা ইউনিয়ন, ডাকঘর ১২৩৪'), false, 'short numbers in an area are fine');
    assert.equal(hasLongNumber('123456789'), false);
    assert.equal(hasLongNumber('১২৩ ৪৫৬ ৭৮৯০'), true);
});

test('text saved without Bangla comes out as question marks and is not printed', () => {
    assert.equal(brokenText('???? ????'), true);
    assert.equal(brokenText('Who? Me'), false);
    const result = checkRows([['1', '??????', '999999900001', ''], ['2', 'Name', '999999900002', '????? ???????']], mapping);
    assert.equal(result.voters.length, 0);
    assert.equal(result.counts.brokenText, 2);
});

test('Excel files are recognised by their first bytes and the Unicode text Excel saves is read', () => {
    assert.equal(isSpreadsheet(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14])), true, 'xlsx');
    assert.equal(isSpreadsheet(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1])), true, 'xls');
    assert.equal(isSpreadsheet(new TextEncoder().encode('PK,name,voter_no')), false);
    assert.equal(isSpreadsheet(new Uint8Array()), false);

    const text = 'নাম\tভোটার নম্বর\r\nনমুনা\t৯৯৯৯৯৯৯০০০০১';
    const units = Array.from('\ufeff' + text, (char) => char.charCodeAt(0));
    const little = new Uint8Array(units.flatMap((unit) => [unit & 0xff, unit >> 8]));
    const big = new Uint8Array(units.flatMap((unit) => [unit >> 8, unit & 0xff]));
    for (const bytes of [little, big, new TextEncoder().encode('\ufeff' + text), new TextEncoder().encode(text)]) {
        assert.equal(decodeText(bytes), text);
    }
});

test('a list over the row limit is refused whole and a full list is accepted', () => {
    const row = ['1', 'N', '999999900001', ''];
    assert.equal(LIMITS.rows, 10_000, 'the server holds no more in one list');
    assert.equal(checkRows(Array(LIMITS.rows + 1).fill(row), mapping).tooMany, true);
    assert.equal(checkRows(Array(LIMITS.rows + 1).fill(row), mapping).voters.length, 0);
    assert.equal(checkRows([row], mapping).tooMany, false);
});

test('only the first fifty problems are listed but all are counted', () => {
    const result = checkRows(Array.from({ length: 80 }, () => ['1', '', '999999900001', '']), mapping);
    assert.equal(result.issues.length, LIMITS.shown);
    assert.equal(result.counts.missingName, 80);
});

test('sample data is invented, in the right layout and free of repeats', () => {
    const voters = sampleVoters(40);
    assert.equal(new Set(voters.map((voter) => voter.voterNo)).size, 40);
    assert.ok(voters.every((voter) => voter.voterNo.startsWith('99999') && voter.name.startsWith('নমুনা')));
    const sample = readTable(sampleCsv());
    const checked = checkRows(sample.rows, sample.mapping);
    assert.equal(checked.voters.length, 6);
    assert.equal(checked.issues.length, 0);
    assert.equal(checked.blanked, 0);
    assert.equal(checked.voters[0].birthDate, '1980-01-01');
});

test('slips come out as the list is, or by address or name in Bangla order', () => {
    const voter = (serial: string, name: string, address: string) => ({ serial, name, voterNo: '99999990000' + serial, centre: '', area: '', address });
    const voters = [voter('1', 'খ', 'বাড়ি ১০'), voter('2', 'ক', 'বাড়ি ২'), voter('3', 'গ', 'আম তলা')];
    const serials = (by: 'serial' | 'name' | 'address') => sortVoters(voters, by).map((entry) => entry.serial);
    assert.deepEqual(serials('serial'), ['1', '2', '3']);
    assert.deepEqual(serials('name'), ['2', '1', '3']);
    assert.deepEqual(serials('address'), ['3', '2', '1'], 'house 2 comes before house 10');
    assert.deepEqual(voters.map((entry) => entry.serial), ['1', '2', '3'], 'the list given is not changed');
});

test('a slip carries only the neutral fields, in the chosen language and digits, and drops blank ones', () => {
    const voter = { serial: '12', name: 'নমুনা ভোটার ০১২', voterNo: '999999900012', centre: 'নমুনা কেন্দ্র ক', area: '' };
    const bn = slipContent(voter, 'bn', 'নমুনা নির্বাচন', '2099-01-21');
    assert.equal(bn.heading, 'ভোটার স্লিপ');
    assert.equal(bn.subheading, 'নমুনা নির্বাচন');
    assert.deepEqual(bn.rows.map((row) => [row.label, row.value]), [
        ['ক্রমিক নং', '১২'], ['নাম', 'নমুনা ভোটার ০১২'], ['ভোটার নম্বর', '৯৯৯৯৯৯৯০০০১২'], ['ভোট কেন্দ্র', 'নমুনা কেন্দ্র ক'], ['ভোটের তারিখ', '২১ জানুয়ারি ২০৯৯'],
    ]);
    assert.deepEqual(bn.printer, [], 'no printer line unless one is given');
    const en = slipContent({ ...voter, serial: '', name: 'Test Voter' }, 'en', 'Test Election', '');
    assert.deepEqual(en.rows.map((row) => row.label), ['Name', 'Voter number', 'Polling centre']);
    assert.equal(en.rows[1].value, '999999900012');
    const text = JSON.stringify([bn, en]).toLowerCase();
    for (const word of ['party', 'candidate', 'symbol', 'vote for', 'দল', 'প্রার্থী', 'প্রতীক', 'photo', 'ছবি']) {
        assert.ok(!text.includes(word), word + ' must not appear on a slip');
    }
});

test('the printer line carries the name, address, mobile, copies and date, in the language of the slip', () => {
    const voter = { serial: '1', name: 'Test Voter', voterNo: '999999900001', centre: 'Centre', area: '' };
    const printer = { name: '  Sample   Press ', address: 'Sample Road', phone: '01000000000', quantity: 5000, date: '2027-01-05' };
    assert.deepEqual(slipContent(voter, 'en', 'Election', '', printer).printer, ['Printed by: Sample Press, Sample Road, Mobile 01000000000', 'Copies: 5000 · Printed on: 5 January 2027']);
    assert.deepEqual(slipContent(voter, 'bn', 'নির্বাচন', '', { ...printer, address: '', phone: '' }).printer, ['মুদ্রণ: Sample Press', 'সংখ্যা: ৫০০০ · মুদ্রণের তারিখ: ৫ জানুয়ারি ২০২৭']);
    assert.deepEqual(slipContent(voter, 'bn', 'নির্বাচন', '', { ...printer, name: '  ' }).printer, [], 'without a name there is no line');
    assert.equal(showDate('2027-01-21', 'bn'), '২১ জানুয়ারি ২০২৭');
    assert.equal(showDate('2027-01-21', 'en'), '21 January 2027');
    assert.equal(showDate('2027-12-01', 'en'), '1 December 2027');
    assert.equal(showDate('2027-13-01', 'en'), '2027-13-01');
    assert.equal(showDate('', 'bn'), '');
    assert.equal(showDate('next week', 'en'), 'next week');
});

test('only what is chosen and fits the size is left on a voter', () => {
    const voter = { serial: '1', name: 'Test Voter', voterNo: '999999900001', centre: 'Centre', area: 'Area', father: 'Father', mother: 'Mother', address: 'Address', birthDate: '1980-02-01' };
    assert.deepEqual(shownFields(SLIP_FIELDS, 4), SLIP_FIELDS);
    assert.deepEqual(shownFields(SLIP_FIELDS, 6), SLIP_FIELDS);
    assert.deepEqual(shownFields(SLIP_FIELDS, 8), ['father', 'address', 'birth_date']);
    assert.deepEqual(shownFields(SLIP_FIELDS, 10), ['father', 'address', 'birth_date']);
    assert.deepEqual(shownFields(SLIP_FIELDS, 14), []);

    const bare = trimVoter(voter, []);
    assert.deepEqual([bare.name, bare.voterNo, bare.serial, bare.centre, bare.area, bare.father, bare.mother, bare.address, bare.birthDate], ['Test Voter', '999999900001', '1', 'Centre', '', '', '', '', '']);
    assert.deepEqual(slipContent(bare, 'en', '', '').rows.map((row) => row.label), ['Serial no.', 'Name', 'Voter number', 'Polling centre']);
    assert.deepEqual(slipContent(trimVoter(voter, SLIP_FIELDS), 'en', '', '').rows.map((row) => row.label),
        ['Serial no.', 'Name', 'Voter number', 'Father', 'Mother', 'Born', 'Address', 'Polling centre', 'Area']);
    assert.equal(slipContent(trimVoter(voter, ['birth_date']), 'en', '', '').rows[3].value, '1 February 1980');
});

test('a long value is broken at its spaces into no more lines than allowed', () => {
    const fits = (line: string) => line.length <= 10;
    assert.deepEqual(wrapText('one two', fits, 2), ['one two']);
    assert.deepEqual(wrapText('one two three four', fits, 2), ['one two', 'three four']);
    assert.equal(wrapText('one two three four five six', fits, 2), null, 'three lines are too many');
    assert.equal(wrapText('one two', (line) => line.length <= 3, 1), null);
    assert.equal(wrapText('unbreakableword', fits, 2), null);
    assert.equal(wrapText('a unbreakableword', fits, 2), null);
});

test('no slip is bigger than the election rules are reported to allow', () => {
    assert.ok(SLIP_MAX.long <= 127 && SLIP_MAX.short <= 76.2, 'inside 5 x 3 inches');
    assert.ok(SLIP_MAX.long <= 120 && SLIP_MAX.short <= 80, 'inside 12 x 8 cm');
    for (const perSheet of PER_SHEET_CHOICES) {
        const { width, height } = LAYOUTS[perSheet];
        assert.ok(Math.max(width, height) <= SLIP_MAX.long && Math.min(width, height) <= SLIP_MAX.short, perSheet + ' per sheet is too big');
    }
});

test('four to fourteen slips fit on an A4 sheet inside its margins, apart from one another', () => {
    assert.deepEqual(PER_SHEET_CHOICES, [4, 6, 8, 10, 14]);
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
    const areas = PER_SHEET_CHOICES.map((perSheet) => LAYOUTS[perSheet].width * LAYOUTS[perSheet].height);
    assert.deepEqual(areas, [...areas].sort((a, b) => b - a), 'fewer to a sheet means bigger slips');
});

test('a long run is cut into parts of at most 500 and nobody is lost', () => {
    const many = sampleVoters(1203);
    const parts = partsOf(many);
    assert.deepEqual(parts.map((part) => part.length), [500, 500, 203]);
    assert.deepEqual(parts.flat(), many);
    assert.deepEqual(partsOf([]), []);
    assert.deepEqual(partsOf(many.slice(0, 500)).map((part) => part.length), [500]);
});

test('a backup comes back whole with its passphrase, and the file holds nothing readable', async () => {
    const text = JSON.stringify({ voters: sampleVoters(50) });
    const file = await lockBackup(text, 'a long synthetic passphrase', fast);
    assert.equal(await unlockBackup(file, 'a long synthetic passphrase'), text);
    const raw = Buffer.from(file).toString('utf8');
    for (const voter of sampleVoters(5)) assert.ok(!raw.includes(voter.voterNo) && !raw.includes(voter.name));
    assert.ok(!raw.includes('passphrase'));
    assert.notDeepEqual(file, await lockBackup(text, 'a long synthetic passphrase', fast), 'a new salt and start value every time');
});

test('a wrong passphrase, a changed file and a file that is not a backup are refused', async () => {
    const file = await lockBackup('{"version":1}', 'the right passphrase', fast);
    const code = (expected: string) => (error: unknown) => error instanceof BackupError && error.code === expected;
    await assert.rejects(unlockBackup(file, 'the wrong passphrase'), code('wrongPassphrase'));
    await assert.rejects(unlockBackup(file, ''), code('wrongPassphrase'));
    const changed = file.slice();
    changed[changed.length - 1] ^= 1;
    await assert.rejects(unlockBackup(changed, 'the right passphrase'), code('wrongPassphrase'));
    const header = file.slice();
    header[30] ^= 1;
    await assert.rejects(unlockBackup(header, 'the right passphrase'), code('wrongPassphrase'), 'the salt is checked too');
    await assert.rejects(unlockBackup(new TextEncoder().encode('name,voter_no'), 'the right passphrase'), code('notBackup'));
    await assert.rejects(unlockBackup(file.slice(0, 20), 'the right passphrase'), code('notBackup'));
});
