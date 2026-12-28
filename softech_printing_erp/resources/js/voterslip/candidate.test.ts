import assert from 'node:assert/strict';
import { test } from 'node:test';
import { callLine, candidateContent, candidateDefaults, candidateSlot, DESIGN_IDS, DESIGNS, emptyCandidate, packBits, previewVoter, readCandidate, slipsPerPage, toGrey } from './candidate.ts';
import { SLIP_MAX, slipWords, toBanglaDigits } from './model.ts';

// Every name and number in this file is invented.

test('every candidate design stays inside the size the election rules are reported to allow', () => {
    for (const id of DESIGN_IDS) {
        const { width, height } = DESIGNS[id];
        assert.ok(Math.max(width, height) <= SLIP_MAX.long && Math.min(width, height) <= SLIP_MAX.short, id + ' is too big');
        assert.ok(Math.max(width, height) <= 127 && Math.min(width, height) <= 76.2, id + ' is over 5 x 3 inches');
    }
});

test('the slips of every design sit on an A4 sheet inside its margins, apart from one another', () => {
    for (const id of DESIGN_IDS) {
        const { paper } = DESIGNS[id];
        assert.deepEqual([paper.width, paper.height].sort((a, b) => a - b), [210, 297], id);
        const slots = Array.from({ length: slipsPerPage(id) }, (_, index) => candidateSlot(index, id));
        for (const slot of slots) {
            assert.ok(slot.x >= 10 && slot.y >= 10 && slot.x + slot.width <= paper.width - 10 && slot.y + slot.height <= paper.height - 10, id + ' goes past a margin');
        }
        slots.forEach((one, index) => slots.slice(index + 1).forEach((other) => {
            const apart = one.x + one.width < other.x || other.x + other.width < one.x || one.y + one.height < other.y || other.y + other.height < one.y;
            assert.ok(apart, id + ' has slips that touch');
        }));
        assert.deepEqual(candidateSlot(slipsPerPage(id), id), slots[0], 'the next sheet starts again');
    }
    assert.deepEqual([slipsPerPage('tall'), slipsPerPage('wide'), slipsPerPage('compact')], [4, 4, 6]);
});

test('the voter part, the candidate part and the printer line of a design are inside its slip and apart', () => {
    for (const id of DESIGN_IDS) {
        const design = DESIGNS[id];
        for (const box of [design.top, design.data, design.footer]) {
            assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= design.width && box.y + box.height <= design.height, id);
        }
        const { data, top, footer } = design;
        assert.ok(data.y + data.height <= footer.y, id + ' writes over the printer line');
        assert.ok(data.y >= top.height || data.x >= top.width, id + ' writes over the candidate');
    }
});

test('the line asking for the vote is what was typed, or made from the symbol, or nothing', () => {
    const candidate = { ...emptyCandidate('bn'), symbolName: 'আনারস' };
    assert.equal(callLine(candidate, 'bn'), 'আনারস মার্কায় ভোট দিন');
    assert.equal(callLine(candidate, 'en'), 'Vote for আনারস');
    assert.equal(callLine({ ...candidate, call: ' নমুনা কথা ' }, 'bn'), 'নমুনা কথা');
    assert.equal(callLine(emptyCandidate('bn'), 'bn'), '');
});

test('a kept candidate is read back with care, and anything unfit is left empty', () => {
    const kept = { ...emptyCandidate('bn'), design: 'wide', name: 'নমুনা প্রার্থী', photo: 'data:image/jpeg;base64,AAAA' };
    assert.deepEqual(readCandidate(JSON.stringify(kept), 'bn'), kept);
    assert.deepEqual(readCandidate(null, 'bn'), emptyCandidate('bn'));
    assert.deepEqual(readCandidate('not json', 'en'), emptyCandidate('en'));
    assert.deepEqual(readCandidate('null', 'bn'), emptyCandidate('bn'));
    const unfit = readCandidate(JSON.stringify({ design: 'huge', name: 'ক'.repeat(500), photo: 'https://example.test/a.jpg', symbol: 7 }), 'bn');
    assert.equal(unfit.design, 'tall');
    assert.equal(unfit.name.length, 60);
    assert.equal(unfit.photo, '');
    assert.equal(unfit.symbol, '');
    assert.equal(emptyCandidate('en').post, candidateDefaults.en.posts[0]);
});

test('a candidate slip carries the voter lines, with numbers in the digits of its language', () => {
    const words = slipWords.bn;
    const content = candidateContent(previewVoter('bn'), words, toBanglaDigits, '');
    assert.deepEqual([content.serial.value, content.voterNo.value, content.voterNo.label], ['১২৫', '৯৯৯৯৯৯৯০০১২৫', 'ভোটার নং']);
    assert.deepEqual([content.father.label, content.mother.label, content.address.label, content.area.label], ['পিতা', 'মাতা', 'ঠিকানা', 'ভোটার এলাকা']);
    assert.equal(content.date.value, '');
    const bare = candidateContent({ serial: '', name: 'নমুনা', voterNo: '999999900001', centre: 'কেন্দ্র', area: '' }, words, toBanglaDigits, '');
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
