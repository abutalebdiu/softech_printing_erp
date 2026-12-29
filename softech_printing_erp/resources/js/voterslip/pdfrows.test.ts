import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brokenText, checkRows, looksGarbled, readPdfRows } from './model.ts';
import { layoutFromItems, rowsFromItems, type PdfItem } from './pdfRows.ts';

// Every name and number here is invented. The tests never read a real voter list.
const piece = (text: string, x: number, y: number, width = text.length * 5, height = 10): PdfItem => ({ text, x, y, width, height });

/** One row of a table at height y: the cells start at the given columns, and a cell of several words is several pieces. */
const row = (y: number, cells: string[], columns = [20, 70, 190, 330, 480]): PdfItem[] => cells.flatMap((cell, index) => {
    let x = columns[index];

    return cell.split(' ').map((word) => {
        const found = piece(word, x, y);
        x += found.width + 3;

        return found;
    });
});

test('pieces on one line become cells, words stay together and the lines come top to bottom', () => {
    const items = [...row(700, ['Serial', 'Name', 'Voter No', 'Centre']), ...row(680, ['1', 'Test One', '999999900001', 'School A']), ...row(660, ['2', 'Test Two Three', '999999900002', 'School A'])];
    assert.deepEqual(rowsFromItems(items), [
        ['Serial', 'Name', 'Voter No', 'Centre'],
        ['1', 'Test One', '999999900001', 'School A'],
        ['2', 'Test Two Three', '999999900002', 'School A'],
    ]);
});

test('the order the PDF wrote the pieces in does not matter: a column written first is still put in its row', () => {
    const items = [...row(700, ['1', 'Test One', '999999900001', 'School A']), ...row(680, ['2', 'Test Two', '999999900002', 'School B'])];
    const byColumn = [...items].sort((a, b) => a.x - b.x || b.y - a.y);
    assert.deepEqual(rowsFromItems(byColumn), rowsFromItems(items));
    assert.deepEqual(rowsFromItems(byColumn), [['1', 'Test One', '999999900001', 'School A'], ['2', 'Test Two', '999999900002', 'School B']]);
});

test('a small difference in height keeps pieces on one line, a larger one starts a new line', () => {
    assert.deepEqual(rowsFromItems([piece('Test', 20, 500.0), piece('One', 45, 502.4)]), [['Test One']]);
    assert.deepEqual(rowsFromItems([piece('Test', 20, 500), piece('One', 45, 480)]), [['Test'], ['One']]);
});

test('pieces that touch join without a space and a narrow gap adds one', () => {
    assert.deepEqual(rowsFromItems([piece('নমু', 20, 500, 12), piece('না', 32, 500, 8), piece('ভোটার', 43, 500, 25)]), [['নমুনা ভোটার']]);
    assert.deepEqual(rowsFromItems([piece('ab', 20, 500, 10), piece('cd', 30.3, 500, 10)]), [['abcd']]);
});

test('empty and space-only pieces and broken numbers are dropped', () => {
    assert.deepEqual(rowsFromItems([]), []);
    assert.deepEqual(rowsFromItems([piece('  ', 20, 500), piece('', 40, 500), piece('A', Number.NaN, 500)]), []);
    assert.deepEqual(rowsFromItems([piece('Test', 20, 500), piece(' ', 60, 500), piece('Row', 200, 500)]), [['Test', 'Row']]);
});

test('a long line that nearly reaches the next column is kept apart from it when columns are asked for', () => {
    // Five lines begin both columns; on the sixth the left text ends 8 short of the right column, closer than a cell gap.
    const items = [700, 686, 672, 658, 644].flatMap((y) => [piece('left', 20, y, 40), piece('right', 300, y, 40)]);
    items.push(piece('a long address', 20, 630, 272), piece('next address', 300, 630, 60));
    const last = (lines: { cells: { text: string }[] }[]) => lines.at(-1)?.cells.map((cell) => cell.text);

    assert.deepEqual(last(layoutFromItems(items)), ['a long address next address']);
    assert.deepEqual(last(layoutFromItems(items, { splitColumns: true })), ['a long address', 'next address']);
});

test('words of one cell stay together when no column begins between them', () => {
    const items = [700, 686, 672, 658, 644].flatMap((y) => [piece('নমুনা', 20, y, 30), piece('ঠিকানা', 56, y, 30)]);
    // Only the last line has a word starting at 100: one line does not make a column.
    items.push(piece('one', 20, 630, 76), piece('line', 100, 630, 20));

    const lines = layoutFromItems(items, { splitColumns: true });
    assert.deepEqual(lines[0].cells.map((cell) => cell.text), ['নমুনা ঠিকানা']);
    assert.deepEqual(lines.at(-1)?.cells.map((cell) => cell.text), ['one line']);
});

test('a heading, the same heading on the next page, page numbers and a centre line are told apart from the rows', () => {
    const heading = ['ক্রমিক', 'নাম', 'ভোটার নং', 'ভোট কেন্দ্র'];
    const lines = [
        ['নমুনা তালিকা'],
        heading,
        ['১', 'নমুনা ভোটার এক', '৯৯৯৯৯৯৯০০০০১', 'নমুনা বিদ্যালয়'],
        ['২', 'নমুনা ভোটার দুই', '৯৯৯৯৯৯৯০০০০২', 'নমুনা বিদ্যালয়'],
        ['পৃষ্ঠা ১'],
        ['1'],
        heading,
        ['৩', 'নমুনা ভোটার তিন', '৯৯৯৯৯৯৯০০০০৩', 'নমুনা বিদ্যালয়'],
        ['৪', 'নমুনা', 'ভোটার', 'চার', '৯৯৯৯৯৯৯০০০০৪'],
        ['2'],
    ];
    const { table, ignored } = readPdfRows(lines);
    assert.deepEqual(table.header, heading);
    assert.deepEqual(table.mapping, { serial: 0, name: 1, voterNo: 2, centre: 3 });
    assert.equal(table.columns, 4);
    assert.equal(table.rows.length, 3);
    assert.equal(table.rows[2][1], 'নমুনা ভোটার তিন');
    assert.equal(ignored.count, 5, 'the title, two page numbers, the page label and the line with another cell count');
    assert.equal(ignored.rowLike, 1, 'only the line with another cell count looks like a row');
    assert.deepEqual(ignored.samples, ['নমুনা তালিকা', 'পৃষ্ঠা ১', '৪ | নমুনা | ভোটার | চার | ৯৯৯৯৯৯৯০০০০৪']);
});

test('without a heading the usual cell count decides, and the columns are left for a person to choose', () => {
    const { table, ignored } = readPdfRows([
        ['1', 'Test One', '999999900001'], ['2', 'Test Two', '999999900002'], ['Centre: School A'], ['3', 'Test Three', '999999900003'], ['4', 'Test Four'],
    ]);
    assert.equal(table.header, null);
    assert.deepEqual(table.mapping, {});
    assert.equal(table.columns, 3);
    assert.equal(table.rows.length, 3);
    assert.deepEqual(ignored.samples, ['Centre: School A', '4 | Test Four']);
});

test('a heading that has another cell count than the rows is not trusted', () => {
    const { table } = readPdfRows([['Name', 'Voter No'], ['1', 'Test One', '999999900001', 'School A'], ['2', 'Test Two', '999999900002', 'School A']]);
    assert.equal(table.header, null);
    assert.deepEqual(table.mapping, {});
    assert.equal(table.columns, 4);
    assert.equal(table.rows.length, 2);
});

test('a PDF with no rows gives an empty table and counts every line as left out', () => {
    const { table, ignored } = readPdfRows([['Title'], ['Page 1'], ['Page 2']]);
    assert.equal(table.rows.length, 0);
    assert.equal(table.columns, 0);
    assert.equal(ignored.count, 3);
    assert.deepEqual(ignored.samples, ['Title', 'Page 1'], 'Page 1 and Page 2 are one kind of line, shown once');
});

test('a value for a field without a column fills every row, and a column always wins', () => {
    const rows = [['Test One', '999999900001'], ['Test Two', '999999900002']];
    const mapping = { name: 0, voterNo: 1 };
    assert.equal(checkRows(rows, mapping).voters.length, 0, 'no centre column and no value: every row is left out');
    assert.equal(checkRows(rows, mapping).counts.missingCentre, 2);

    const filled = checkRows(rows, mapping, 1, { centre: '  Test   School ', area: 'Ward 9' });
    assert.deepEqual(filled.voters.map((voter) => [voter.centre, voter.area]), [['Test School', 'Ward 9'], ['Test School', 'Ward 9']]);

    const withColumn = checkRows([['Test One', '999999900001', 'School From Column']], { ...mapping, centre: 2 }, 1, { centre: 'Ignored Value' });
    assert.equal(withColumn.voters[0].centre, 'School From Column');
    assert.equal(checkRows([['Test One', '999999900001', '']], { ...mapping, centre: 2 }, 1, { centre: 'Ignored Value' }).counts.missingCentre, 1, 'an empty cell in a chosen column is not filled in');

    assert.equal(checkRows(rows, mapping, 1, { centre: 'x'.repeat(200) }).counts.tooLong, 2);
});

test('text from a PDF that went through the whole reading ends up as checked voters', () => {
    const columns = [20, 70, 190, 330];
    const page = [
        ...row(700, ['ক্রমিক', 'নাম', 'ভোটার নং', 'ভোট কেন্দ্র'], columns),
        ...row(680, ['১', 'নমুনা ভোটার এক', '৯৯৯৯৯৯৯০০০০১', 'নমুনা বিদ্যালয়'], columns),
        ...row(660, ['২', 'নমুনা ভোটার দুই', '৯৯৯৯৯৯৯০০০০২', 'নমুনা বিদ্যালয়'], columns),
        ...row(660, ['২', 'নমুনা ভোটার দুই', '৯৯৯৯৯৯৯০০০০২', 'নমুনা বিদ্যালয়'], columns).map((found) => ({ ...found, y: 640 })),
        piece('১', 300, 40),
    ];
    const { table, ignored } = readPdfRows(rowsFromItems(page));
    const checked = checkRows(table.rows, table.mapping, 1);
    assert.equal(checked.voters.length, 2);
    assert.equal(checked.counts.duplicateNumber, 1);
    assert.deepEqual(checked.voters.map((voter) => voter.voterNo), ['999999900001', '999999900002']);
    assert.equal(ignored.count, 1);
});

test('leftover font codes are caught and ordinary Bangla, English and numbers are not', () => {
    assert.equal(looksGarbled([['১', 'নমুনা ভোটার এক', '৯৯৯৯৯৯৯০০০০১', 'নমুনা বিদ্যালয়'], ['2', 'Test Two Three Four', '999999900002', 'School A, Ward 9']]), false);
    assert.equal(looksGarbled([["‡gvt Avãyj Kwig", "wcZv: ‡gvt ‡iRvDj", "MÖvg: ‡KvUvwjcvov"], ["‡gvt Avãyj Kwig", "wcZv: ‡gvt ‡iRvDj", "MÖvg: ‡KvUvwjcvov"]]), true);
    assert.equal(looksGarbled([['\ue001\ue002\ue003\ue004\ue005\ue006\ue007\ue008\ue009\ue00a\ue00b\ue00c\ue00d\ue00e\ue00f\ue010\ue011\ue012\ue013\ue014\ue015']]), true);
    assert.equal(looksGarbled([['\ufffd\ufffd\ufffd']]), false, 'a few characters are too little to judge');
    assert.equal(looksGarbled([]), false);
});

test('good Bangla passes and the marks of a failed reading are found', () => {
    for (const good of ['নমুনা ভোটার ক্ষুদ্র শ্রেষ্ঠ', 'ইব্রাহিম মোঃ কুমার রাণী ঋতু', 'দত্ত ভট্টাচার্য ক্রমিক বিদ্যালয় ওয়ার্ড', 'অা', 'কৌশিক সংঘ চাঁদ', 'Sample Voter 001, Ward 9']) {
        assert.equal(brokenText(good), false, good);
    }
    assert.equal(brokenText('নমুনা তািলকা'), true, 'a vowel sign after another vowel sign');
    assert.equal(brokenText('িবদ্যালয়'), true, 'a vowel sign at the start of a word');
    assert.equal(brokenText('নমুনা \u0000ভাটার'), true, 'a missing-character mark');
    assert.equal(brokenText('নমুনা \ufffd'), true);
    assert.equal(brokenText('নমুনা \ue001'), true);
    assert.equal(brokenText('first line\nsecond line\tcell'), false, 'a line break and a tab are not damage');
});

test('a row whose text could not be read is left out and counted, not kept with holes in it', () => {
    const mapping = { name: 0, voterNo: 1, centre: 2 };
    const checked = checkRows([
        ['নমুনা ভোটার', '999999900001', 'নমুনা বিদ্যালয়'],
        ['নমুনা \u0000ুদ্র', '999999900002', 'নমুনা বিদ্যালয়'],
        ['নমুনা ভোটার তিন', '999999900003', 'নমুনা িবদ্যালয়'],
    ], mapping);
    assert.deepEqual(checked.voters.map((voter) => voter.voterNo), ['999999900001']);
    assert.equal(checked.counts.brokenText, 2);
    assert.deepEqual(checked.issues, [{ line: 2, code: 'brokenText' }, { line: 3, code: 'brokenText' }]);
});

test('a list is refused as a whole when many cells are broken, and one stray cell only costs its own row', () => {
    const good = ['নমুনা ভোটার ক্ষুদ্র', 'নমুনা বিদ্যালয় ক'];
    const many = Array.from({ length: 200 }, (_, index) => (index === 7 ? ['নমুনা \u0000ুদ্র', good[1]] : good));
    assert.equal(looksGarbled(many), false);
    const visualOrder = Array.from({ length: 40 }, (_, index) => (index % 3 === 0 ? ['নমুনা তািলকা', 'নমুনা িবদ্যালয়'] : good));
    assert.equal(looksGarbled(visualOrder), true);
    assert.equal(looksGarbled([['১', '২'], ['3', '4']]), false, 'numbers alone are not text');
});
