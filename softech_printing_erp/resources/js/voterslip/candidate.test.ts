import assert from 'node:assert/strict';
import { test } from 'node:test';
import { callLine, candidateContent, candidateSlot, DESIGN_IDS, DESIGNS, designFor, packBits, placeOf, previewVoter, ROLES, slipsPerPage, toDrawing, toGrey, type SavedCandidate } from './candidate.ts';
import { PER_SHEET_CHOICES, SLIP_MAX, slipWords, toBanglaDigits } from './model.ts';

// Every name and number in this file is invented.

const every = DESIGN_IDS.flatMap((id) => PER_SHEET_CHOICES.map((size) => ({ name: id + ' at ' + size, size, design: designFor(id, size) })));

test('every design at every size stays inside what the election rules are reported to allow', () => {
    for (const { name, design: { width, height } } of every) {
        assert.ok(Math.max(width, height) <= SLIP_MAX.long && Math.min(width, height) <= SLIP_MAX.short, name + ' is too big');
        assert.ok(Math.max(width, height) <= 127 && Math.min(width, height) <= 76.2, name + ' is over 5 x 3 inches');
    }
});

test('every design puts the chosen number of slips on an A4 sheet, inside its margins and apart', () => {
    for (const { name, size, design } of every) {
        assert.equal(slipsPerPage(design), size, name);
        assert.deepEqual([design.paper.width, design.paper.height].sort((a, b) => a - b), [210, 297], name);
        const slots = Array.from({ length: size }, (_, index) => candidateSlot(index, design));
        for (const slot of slots) {
            assert.ok(slot.x >= 10 && slot.y >= 10 && slot.x + slot.width <= design.paper.width - 10 && slot.y + slot.height <= design.paper.height - 10, name + ' goes past a margin');
        }
        slots.forEach((one, index) => slots.slice(index + 1).forEach((other) => {
            const apart = one.x + one.width < other.x || other.x + other.width < one.x || one.y + one.height < other.y || other.y + other.height < one.y;
            assert.ok(apart, name + ' has slips that touch');
        }));
        assert.deepEqual(candidateSlot(size, design), slots[0], 'the next sheet starts again');
    }
});

test('the voter part, the candidate part and the printer line are inside the slip and apart', () => {
    for (const { name, design } of every) {
        for (const box of [design.top, design.data, design.footer]) {
            assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= design.width && box.y + box.height <= design.height, name);
        }
        const { data, top, footer } = design;
        assert.ok(data.y + data.height <= footer.y, name + ' writes over the printer line');
        assert.ok(data.y >= top.height || data.x >= top.width, name + ' writes over the candidate');
    }
});

test('each design keeps its own layout at the size it was made for and uses the column layout elsewhere', () => {
    assert.equal(designFor('tall', 4), DESIGNS.tall);
    assert.equal(designFor('wide', 4), DESIGNS.wide);
    assert.equal(designFor('compact', 6), DESIGNS.compact);
    assert.deepEqual([designFor('tall', 6).shape, designFor('compact', 4).shape, designFor('banner', 14).shape], ['strip', 'strip', 'strip']);
    assert.equal(designFor('banner', 14).look, 'banner');
});

const saved: SavedCandidate = {
    id: 1, name: 'নমুনা প্রার্থী', role: 'member', union_name: 'নমুনাপুর', ward: '7', symbol_name: 'আনারস', phone: '', address: '',
    heading: '', call_line: '', vote_date: '', note: '', has_photo: false, has_symbol: false, has_poster: false,
};
const noPictures = { photo: '', symbol: '', poster: '' };

test('the line asking for the vote is what was typed, or made from the symbol, or nothing', () => {
    assert.equal(callLine({ call: '', symbolName: 'আনারস' }, 'bn'), 'আনারস মার্কায় ভোট দিন');
    assert.equal(callLine({ call: '', symbolName: 'আনারস' }, 'en'), 'Vote for আনারস');
    assert.equal(callLine({ call: ' নমুনা কথা ', symbolName: 'আনারস' }, 'bn'), 'নমুনা কথা');
    assert.equal(callLine({ call: '', symbolName: '' }, 'bn'), '');
});

test('a saved candidate becomes the words of a slip in the slip language', () => {
    const bn = toDrawing(saved, noPictures, 'wide', 'bn');
    assert.deepEqual([bn.design, bn.heading, bn.post, bn.place], ['wide', 'আসন্ন ইউনিয়ন পরিষদ নির্বাচনে', 'সাধারণ সদস্য পদপ্রার্থী', 'নমুনাপুর ইউনিয়ন, ওয়ার্ড ৭']);
    const en = toDrawing({ ...saved, heading: 'Our election' }, noPictures, 'tall', 'en');
    assert.deepEqual([en.heading, en.post], ['Our election', 'Candidate for Member']);
    assert.equal(placeOf({ role: 'chairman', union_name: 'নমুনাপুর ইউনিয়ন', ward: '' }, 'bn'), 'নমুনাপুর ইউনিয়ন', 'the word is not said twice');
    assert.equal(placeOf({ role: 'mayor', union_name: 'নমুনা পৌরসভা', ward: '' }, 'bn'), 'নমুনা পৌরসভা', 'a town is not a union');
    assert.equal(placeOf({ role: 'councillor', union_name: '', ward: 'ওয়ার্ড ৩' }, 'bn'), 'ওয়ার্ড ৩');
    assert.equal(ROLES.length, 5);
});

test('a candidate slip carries the voter lines, with numbers in the digits of its language', () => {
    const words = slipWords.bn;
    const content = candidateContent(previewVoter('bn'), words, toBanglaDigits, '১ জানুয়ারি ১৯৮০', '');
    assert.deepEqual([content.serial.value, content.voterNo.value, content.voterNo.label], ['১২৫', '৯৯৯৯৯৯৯০০১২৫', 'ভোটার নং']);
    assert.deepEqual([content.father.label, content.mother.label, content.address.label, content.area.label], ['পিতা', 'মাতা', 'ঠিকানা', 'ভোটার এলাকা']);
    assert.deepEqual([content.birth.label, content.birth.value, content.date.value], ['জন্ম তারিখ', '১ জানুয়ারি ১৯৮০', '']);
    const bare = candidateContent({ serial: '', name: 'নমুনা', voterNo: '999999900001', centre: 'কেন্দ্র', area: '' }, words, toBanglaDigits, '', '');
    assert.deepEqual([bare.father.value, bare.mother.value, bare.address.value, bare.area.value, bare.serial.value], ['', '', '', '', '']);
});

test('a picture is packed one bit a dot: rows fill whole bytes, the left dot highest, and 1 is white', () => {
    const white = [255, 255, 255, 255];
    const black = [0, 0, 0, 255];
    // Ten dots wide, two rows: two bytes a row.
    const rows = [[black, white, white, white, white, white, white, white, black, white], [white, white, white, white, white, white, white, black, white, black]];
    const rgba = new Uint8ClampedArray(rows.flat(2));
    assert.deepEqual([...packBits(rgba, 10, 2)], [0b0111_1111, 0b0100_0000, 0b1111_1110, 0b1000_0000]);
});

test('colours become greys', () => {
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 255, 255, 255, 255]);
    toGrey(rgba);
    assert.deepEqual([...rgba], [76, 76, 76, 255, 255, 255, 255, 255]);
});
