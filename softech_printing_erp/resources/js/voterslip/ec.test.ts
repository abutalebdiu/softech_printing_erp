import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeEcText, hasEcGlyphs, isDrawingOrder } from './ecFont.ts';
import { readEcList } from './ecList.ts';
import { checkRows } from './model.ts';
import type { Line } from './pdfRows.ts';

// Every name and number here is invented. The words used to check the decoder are common words and place names only.
// The visual strings are written the way the Commission's font stores text: a vowel sign before its letter, the
// r-mark after its letter, and conjuncts as single glyphs given by their glyph number (Ï = 207 is ে, ĩ = 297 is ন্স).

test('vowel signs drawn first go after their letters, and two-part vowels join', () => {
    assert.equal(decodeEcText('িপতা'), 'পিতা');
    assert.equal(decodeEcText('Ïভাটার'), 'ভোটার');
    assert.equal(decodeEcText('Ïমাঃ'), 'মোঃ');
    assert.equal(decodeEcText('Ïপশা'), 'পেশা');
    assert.equal(decodeEcText('Ïবগম'), 'বেগম');
    assert.equal(decodeEcText('Řিমক'), 'শ্রমিক');
    assert.equal(decodeEcText('Ðক'), 'কৈ');
});

test('conjunct glyphs, the y-mark and the r-mark are put in their logical places', () => {
    assert.equal(decodeEcText('মুĩীগý'), 'মুন্সীগঞ্জ');
    assert.equal(decodeEcText('জĥ'), 'জন্ম');
    assert.equal(decodeEcText('বËবসা'), 'ব্যবসা');
    assert.equal(decodeEcText('ÏমাŌা'), 'মোল্লা');
    assert.equal(decodeEcText('ÏমাহাŇদ'), 'মোহাম্মদ');
    assert.equal(decodeEcText('ও\u09dfাডÎ'), 'ও\u09af\u09bcার্ড', 'the output is normalised, so য় comes out as য and a dot');
    assert.equal(decodeEcText('মুÏশÎদ'), 'মুর্শেদ', 'the vowel sign and the r-mark both belong to শ');
});

test('decoding is only for text stored in drawing order, which the father label shows', () => {
    assert.equal(isDrawingOrder(['নাম: নমুনা', 'িপতা: নমুনা', 'িপতা: নমুনা', 'পিতা: নমুনা']), true);
    assert.equal(isDrawingOrder(['নাম: নমুনা', 'পিতা: নমুনা', 'পিতা: নমুনা']), false);
    assert.equal(isDrawingOrder([]), false);
});

test('a half-form joins the letter after it, also when a vowel sign comes first', () => {
    assert.equal(decodeEcText('কËা\u008cটনÏম\u008cট'), 'ক্যান্টনমেন্ট');
    assert.equal(decodeEcText('ডা\u09dfম\u008cড'), 'ডা\u09af\u09bcমন্ড');
});

test('conjuncts and half-forms met in a list of 2026 are read', () => {
    assert.equal(decodeEcText('\u00ddা'), 'ক্বা', 'glyph 221');
    assert.equal(decodeEcText('বা\u09bf\u0132'), 'বাপ্পি', 'glyph 306');
    assert.equal(decodeEcText('স\u0133া'), 'সপ্না', 'glyph 307');
    assert.equal(decodeEcText('ভা\u0091গা'), 'ভাম্গা', 'glyph 145 is a half ম');
    assert.equal(decodeEcText('আি\u0094দ'), 'আল্দি', 'glyph 148 is a half ল');
    assert.equal(decodeEcText('উ\u00a2 '), 'উন্ ', 'glyph 162 stands alone');
});

test('the moon-dot drawn before a vowel sign goes after it', () => {
    assert.equal(decodeEcText('খ\u0981া'), 'খা\u0981');
    assert.equal(decodeEcText('Ïচ\u0981\u09d7'), 'চৌ\u0981', 'also after a vowel sign in two parts');
    assert.equal(decodeEcText('চ\u0981দ'), 'চ\u0981দ', 'and stays where it is with no sign after it');
});

test('a glyph that is not in the table is not guessed, and a sign with nothing to stand on is marked', () => {
    assert.equal(decodeEcText('নাম\u008f'), 'নাম\ufffd');
    assert.equal(decodeEcText('ি'), '\ufffd');
    assert.equal(decodeEcText('Î'), '\ufffd');
    assert.equal(decodeEcText('ক\u0130খ'), 'ক\ufffdখ');
    assert.equal(decodeEcText('Ï '), '\ufffd ');
    assert.equal(hasEcGlyphs('মুĩীগý'), true);
    assert.equal(hasEcGlyphs('মুন্সীগঞ্জ Sample 123'), false);
});

const WARD = 'ও\u09af\u09bcার্ড';
const columns = [70, 307, 544];
const line = (y: number, cells: [number, string][]): Line => ({ y, cells: cells.map(([x, text]) => ({ x, text })) });
type Voter = { serial: string; name: string; number: string; wrap?: string };

/** One page: a heading, then rows of three blocks. A block is five labelled lines (father, mother, job and address are present). */
function page(area: string | null, rows: Voter[][], footer = true): Line[] {
    const lines: Line[] = [line(580, [[67, 'ফরম-১']]), line(560, [[67, 'অঞ্চল: ঢাকা'], [250, 'জেলা: নমুনা']])];
    if (area !== null) {
        lines.push(line(540, [[67, 'ইউনিয়ন/ওয়ার্ড/ক্যাঃ বোঃ : নমুনা ইউনিয়ন']]));
        lines.push(line(530, [[67, 'ওয়ার্ড নম্বর (ইউনিয়ন পরিষদের জন্য) : ৭'], [350, 'ডাকঘর : নমুনা']]));
        lines.push(line(520, [[67, 'ভোটার এলাকার নাম : ' + area], [350, 'ভোটার এলাকার নম্বর : ০২৮১']]));
    }
    rows.forEach((row, index) => {
        let y = 480 - index * 120;
        const put = (make: (voter: Voter) => string | null) => {
            const cells = row.flatMap((voter, column) => {
                const text = make(voter);

                return text === null ? [] : [[columns[column], text] as [number, string]];
            });
            if (cells.length > 0) lines.push(line(y, cells));
            y -= 10;
        };
        put((voter) => `${voter.serial}. নাম: ${voter.name}`);
        put((voter) => voter.wrap ?? null);
        put((voter) => (voter.number === '' ? null : `ভোটার নং: ${voter.number}`));
        put(() => 'পিতা: নমুনা পিতা');
        put(() => 'মাতা: নমুনা মাতা');
        put(() => 'পেশা: কৃষক, জন্ম তারিখ: ০১/০১/১৯৮০');
        put(() => 'ঠিকানা: নমুনা গ্রাম, নমুনা ডাকঘর');
    });
    if (footer) lines.push(line(20, [[400, '১']]));

    return lines;
}

const v = (serial: number, name = 'নমুনা ভোটার ' + serial, number = '9999999' + String(serial).padStart(5, '0')): Voter => ({ serial: String(serial), name, number });
const same = (text: string) => text;

test('three blocks side by side are read in order, with the area from each page heading', () => {
    const first = page('নমুনা এলাকা ক', [[v(1), v(2), v(3)], [v(4), v(5), v(6)]]);
    const second = page('নমুনা এলাকা খ', [[v(7), v(8), v(9)]]);
    const read = readEcList([first, second], same);
    assert.ok(read);
    assert.equal(read.blocks, 9);
    assert.equal(read.unread, 0);
    assert.deepEqual(read.rows.map((row) => row[0]), ['1', '2', '3', '4', '5', '6', '7', '8', '9'], 'row by row, left to right, page after page');
    assert.deepEqual(read.rows[0], ['1', 'নমুনা ভোটার 1', '999999900001', 'নমুনা এলাকা ক, ' + WARD + ' ৭, নমুনা ইউনিয়ন']);
    assert.equal(read.rows[6][3], 'নমুনা এলাকা খ, ' + WARD + ' ৭, নমুনা ইউনিয়ন');
});

test('father, mother, job, birth date and address are never in what is returned', () => {
    const read = readEcList([page('নমুনা এলাকা', [[v(1), v(2), v(3)]])], same);
    assert.ok(read);
    const everything = JSON.stringify(read);
    for (const secret of ['নমুনা পিতা', 'নমুনা মাতা', 'কৃষক', '১৯৮০', 'নমুনা গ্রাম', 'ডাকঘর']) assert.equal(everything.includes(secret), false, secret);
    assert.equal(read.rows.every((row) => row.length === 4), true);
});

test('father, mother, address and birth date are read only when asked for, with an address that runs onto a second line', () => {
    const lines = page('নমুনা এলাকা', [[v(1), v(2), v(3)]]);
    // The first block's address goes on for one more line, just below it in the same column.
    const address = lines.find((entry) => entry.cells.some((cell) => cell.text.startsWith('ঠিকানা')));
    assert.ok(address);
    lines.splice(lines.indexOf(address) + 1, 0, line(address.y - 10, [[columns[0], 'নমুনা থানা,']]));
    const read = readEcList([lines], same, true);
    assert.ok(read);
    assert.deepEqual(read.rows[0].slice(4), ['নমুনা পিতা', 'নমুনা মাতা', 'নমুনা গ্রাম, নমুনা ডাকঘর নমুনা থানা', '০১/০১/১৯৮০']);
    assert.deepEqual(read.rows[1].slice(4), ['নমুনা পিতা', 'নমুনা মাতা', 'নমুনা গ্রাম, নমুনা ডাকঘর', '০১/০১/১৯৮০']);
    assert.equal(JSON.stringify(read).includes('কৃষক'), false, 'the job is never read');
});

test('a page number under the last block does not become part of an address', () => {
    // The footer sits far below the blocks, in the column of the second one.
    const read = readEcList([page('নমুনা এলাকা', [[v(1), v(2), v(3)]])], same, true);
    assert.ok(read);
    assert.deepEqual(read.rows.map((row) => row[6]), Array(3).fill('নমুনা গ্রাম, নমুনা ডাকঘর'));
});

test('a name that wraps onto a second line is joined, and a block with no voter number is left out and counted', () => {
    const wrapped: Voter = { ...v(1, 'নমুনা অনেক লম্বা'), wrap: 'কাল্পনিক নাম' };
    const noNumber: Voter = { ...v(2), number: '' };
    const read = readEcList([page('নমুনা এলাকা', [[wrapped, noNumber, v(3)], [v(4), v(5), v(6)]])], same);
    assert.ok(read);
    assert.equal(read.rows[0][1], 'নমুনা অনেক লম্বা কাল্পনিক নাম');
    assert.deepEqual(read.rows.map((row) => row[0]), ['1', '3', '4', '5', '6']);
    assert.equal(read.blocks, 6);
    assert.equal(read.unread, 1);
});

test('a later page with a shorter heading keeps the ward and the other parts from the page before', () => {
    const long = page('নমুনা এলাকা', [[v(1), v(2), v(3)]]);
    const short: Line[] = [line(560, [[67, 'জেলা: নমুনা']]), line(520, [[67, 'ভোটার এলাকার নাম: নমুনা এলাকা']]), ...page(null, [[v(4), v(5), v(6)]]).slice(2)];
    const read = readEcList([long, short], same);
    assert.ok(read);
    assert.equal(read.rows.length, 6);
    assert.equal(new Set(read.rows.map((row) => row[3])).size, 1, 'one area text for the whole list');
    assert.equal(read.rows[5][3], 'নমুনা এলাকা, ' + WARD + ' ৭, নমুনা ইউনিয়ন');
});

test('a page with fewer columns, one without a heading, and a footer line do not disturb the rest', () => {
    const first = page('নমুনা এলাকা', [[v(1), v(2), v(3)]]);
    const second = page(null, [[v(4), v(5)]]);
    const read = readEcList([first, second], same);
    assert.ok(read);
    assert.equal(read.rows.length, 5);
    assert.equal(read.rows[3][3], read.rows[0][3], 'a page with no heading keeps the area of the page before');
    assert.equal(read.rows[4][1], 'নমুনা ভোটার 5');
});

test('what the cover and the page headings say is returned beside the rows', () => {
    const cover: Line[] = [
        line(560, [[67, 'ছবি ছাড়া ভোটার তালিকা (পুরুষ)']]),
        line(540, [[67, 'জেলা: নমুনা জেলা']]),
        line(520, [[67, 'উপজেলা/থানা: নমুনা সদর']]),
        line(500, [[67, 'প্রকাশের তারিখ: ০৯/১২/২০২৬']]),
        line(480, [[67, 'সর্বমোট ভোটার সংখ্যা'], [300, '৭৭৯']]),
        line(460, [[67, 'মোট পুরুষ ভোটার সংখ্যা: ৪০৮']]),
    ];
    const read = readEcList([cover, page('নমুনা এলাকা', [[v(1), v(2), v(3)]])], same);
    assert.ok(read);
    assert.equal(read.total, 408, 'the count for this kind of list, not for the whole area');
    assert.deepEqual(read.details, {
        gender: 'পুরুষ', district: 'নমুনা জেলা', upazila: 'নমুনা সদর', union: 'নমুনা ইউনিয়ন', ward: '৭', area: 'নমুনা এলাকা', area_no: '০২৮১', post_office: 'নমুনা', post_code: '', published: '2026-12-09',
    });
    assert.equal(readEcList([page('নমুনা এলাকা', [[v(1), v(2), v(3)]])], same)?.total, null);
});

test('text of two voters or two columns that the file gives as one piece is told apart', () => {
    const lines = page('নমুনা এলাকা', [[v(1), v(2), v(3)]]);
    const mother = lines.find((entry) => entry.cells[0]?.text.startsWith('মাতা'));
    assert.ok(mother);
    // A watermark drawn just before the second column, run together with that column's mother line.
    mother.cells.splice(1, 1, { x: 275, text: 'নমুনা ছাপ মাতা: নমুনা মাতা' });
    const job = lines.find((entry) => entry.cells[0]?.text.startsWith('পেশা'));
    assert.ok(job);
    // The first two columns' lines given as one piece.
    job.cells.splice(0, 2, { x: columns[0], text: 'পেশা: কৃষক, জন্ম তারিখ: ০২/০২/১৯৮২ পেশা: গৃহিণী, জন্ম তারিখ: ০৩/০৩/১৯৮৩' });
    const read = readEcList([lines], same, true);
    assert.ok(read);
    assert.deepEqual(read.rows.map((row) => row[5]), Array(3).fill('নমুনা মাতা'));
    assert.deepEqual(read.rows.map((row) => row[7]), ['০২/০২/১৯৮২', '০৩/০৩/১৯৮৩', '০১/০১/১৯৮০']);
    assert.equal(read.rows[0][5].includes('ছাপ'), false);
});

test('pages that are not a Commission list give null, so the ordinary table reading can be tried', () => {
    const table: Line[] = [line(500, [[20, 'নাম'], [100, 'ভোটার নং']]), line(480, [[20, 'নমুনা এক'], [100, '999999900001']]), line(460, [[20, 'নমুনা দুই'], [100, '999999900002']])];
    assert.equal(readEcList([table], same), null);
    assert.equal(readEcList([], same), null);
    assert.equal(readEcList([page('নমুনা', [[v(1), v(2)]])], same), null, 'two blocks are too few to call it a list');
});

test('a list in the Commission font is decoded, read and checked: unknown glyphs cost only their own rows', () => {
    // Visual text as the font stores it: "ÏমাহাŇদ" is a common name, "মুĩীগý" a place, "নমুনা" is invented.
    const stored = page('নমুনা এলাকা', [
        [v(1, 'নমুনা ÏমাহাŇদ'), v(2, 'নমুনা মুÏশÎদ'), v(3, 'নমুনা ভোটার\u0094')],
        [v(4, 'নমুনা জĥ'), v(5, 'নমুনা Řিমক'), v(6, 'নমুনা ভোটার')],
    ]);
    const read = readEcList([stored], decodeEcText);
    assert.ok(read);
    assert.equal(read.rows.length, 6);
    assert.deepEqual(read.rows.map((row) => row[1]), ['নমুনা মোহাম্মদ', 'নমুনা মুর্শেদ', 'নমুনা ভোটার\ufffd', 'নমুনা জন্ম', 'নমুনা শ্রমিক', 'নমুনা ভোটার']);

    const checked = checkRows(read.rows, { serial: 0, name: 1, voterNo: 2, area: 3 });
    assert.equal(checked.voters.length, 5);
    assert.equal(checked.counts.brokenText, 1);
    assert.deepEqual(checked.issues, [{ line: 3, code: 'brokenText' }]);
    assert.equal(checked.voters[0].voterNo, '999999900001');
});
