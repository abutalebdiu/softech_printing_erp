import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isGregorianDate, isLeap, monthLengths, toBangla, toGregorian, weekday } from './calendar.ts';
import { amountToWords, banglaWords, englishWords, numberToWords } from './numberWords.ts';
import { transliterate } from './phonetic.ts';

const n = (value: number | string) => BigInt(value);

test('Bangla number words follow the lakh and crore groups', () => {
    const cases: [number | string, string][] = [
        [0, 'শূন্য'], [1, 'এক'], [9, 'নয়'], [10, 'দশ'], [11, 'এগারো'], [14, 'চৌদ্দ'], [19, 'ঊনিশ'], [20, 'বিশ'], [25, 'পঁচিশ'], [29, 'ঊনত্রিশ'],
        [35, 'পঁয়ত্রিশ'], [37, 'সাঁইত্রিশ'], [45, 'পঁয়তাল্লিশ'], [58, 'আটান্ন'], [63, 'তেষট্টি'], [72, 'বাহাত্তর'], [78, 'আটাত্তর'], [89, 'ঊননব্বই'],
        [99, 'নিরানব্বই'], [100, 'এক শত'], [101, 'এক শত এক'], [250, 'দুই শত পঞ্চাশ'], [999, 'নয় শত নিরানব্বই'], [1000, 'এক হাজার'],
        [1250, 'এক হাজার দুই শত পঞ্চাশ'], [10000, 'দশ হাজার'], [99999, 'নিরানব্বই হাজার নয় শত নিরানব্বই'], [100000, 'এক লক্ষ'],
        [125000, 'এক লক্ষ পঁচিশ হাজার'], [1000000, 'দশ লক্ষ'], [10000000, 'এক কোটি'], [10000001, 'এক কোটি এক'],
        [123456789, 'বারো কোটি চৌত্রিশ লক্ষ ছাপ্পান্ন হাজার সাত শত ঊননব্বই'], [1000000000, 'এক শত কোটি'],
        [1000000000000, 'এক লক্ষ কোটি'],
    ];
    for (const [value, words] of cases) assert.equal(banglaWords(n(value)), words, String(value));
});

test('every number from 1 to 99 has its own word and no two are the same', () => {
    const words = Array.from({ length: 99 }, (_, index) => banglaWords(n(index + 1)));
    assert.equal(new Set(words).size, 99);
    assert.ok(words.every((word) => /^[ঀ-৿]+$/.test(word)));
});

test('English number words use lakh and crore and "and" before the last part', () => {
    const cases: [number | string, string][] = [
        [0, 'zero'], [7, 'seven'], [21, 'twenty-one'], [100, 'one hundred'], [101, 'one hundred and one'], [1250, 'one thousand two hundred and fifty'],
        [1050, 'one thousand and fifty'], [100000, 'one lakh'], [100001, 'one lakh and one'], [125000, 'one lakh twenty-five thousand'],
        [10000000, 'one crore'], [123456789, 'twelve crore thirty-four lakh fifty-six thousand seven hundred and eighty-nine'],
        [1000000000000, 'one lakh crore'],
    ];
    for (const [value, words] of cases) assert.equal(englishWords(n(value)), words, String(value));
});

test('typed numbers accept Bangla digits, commas and spaces', () => {
    const result = numberToWords('১,২৫০');
    assert.ok(result.ok);
    assert.equal(result.words.bn, 'এক হাজার দুই শত পঞ্চাশ');
    assert.equal(result.words.en, 'One thousand two hundred and fifty');
    const decimal = numberToWords('12.50');
    assert.ok(decimal.ok);
    assert.equal(decimal.words.bn, 'বারো দশমিক পাঁচ শূন্য');
    assert.equal(decimal.words.en, 'Twelve point five zero');
    const leading = numberToWords('007');
    assert.ok(leading.ok);
    assert.equal(leading.words.en, 'Seven');
});

test('numbers that cannot be read are refused with a reason', () => {
    const reasons: [string, string][] = [['', 'empty'], ['  ', 'empty'], ['abc', 'format'], ['1.2.3', 'format'], ['1e5', 'format'], ['-5', 'negative'], ['.5', 'format'], ['12345678901234', 'long']];
    for (const [text, reason] of reasons) {
        const result = numberToWords(text);
        assert.equal(result.ok, false, text);
        assert.equal(!result.ok && result.reason, reason, text);
    }
    assert.ok(numberToWords('9999999999999').ok);
    const amount = amountToWords('1.234');
    assert.equal(!amount.ok && amount.reason, 'decimals');
});

test('an amount is written as taka and poisha the way a cheque is', () => {
    const cases: [string, string, string][] = [
        ['1250', 'এক হাজার দুই শত পঞ্চাশ টাকা মাত্র', 'One thousand two hundred and fifty taka only'],
        ['1250.50', 'এক হাজার দুই শত পঞ্চাশ টাকা পঞ্চাশ পয়সা মাত্র', 'One thousand two hundred and fifty taka and fifty poisha only'],
        ['0.75', 'পঁচাত্তর পয়সা মাত্র', 'Seventy-five poisha only'],
        ['0', 'শূন্য টাকা মাত্র', 'Zero taka only'],
        ['5.5', 'পাঁচ টাকা পঞ্চাশ পয়সা মাত্র', 'Five taka and fifty poisha only'],
        ['১,০০,০০০', 'এক লক্ষ টাকা মাত্র', 'One lakh taka only'],
    ];
    for (const [text, bn, en] of cases) {
        const result = amountToWords(text);
        assert.ok(result.ok, text);
        assert.deepEqual(result.words, { bn, en }, text);
    }
});

test('the Bangla year starts on 14 April and the month lengths follow the national calendar', () => {
    assert.deepEqual(toBangla({ year: 2026, month: 4, day: 14 }), { year: 1433, month: 1, day: 1 });
    assert.deepEqual(toBangla({ year: 2026, month: 4, day: 13 }), { year: 1432, month: 12, day: 30 });
    assert.deepEqual(monthLengths(2026), [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, 29, 30]);
    assert.deepEqual(monthLengths(2023), [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, 30, 30]);
    for (const year of [1999, 2023, 2024, 2026, 2099, 2100]) {
        assert.equal(monthLengths(year).reduce((sum, length) => sum + length, 0), isLeap(year + 1) ? 366 : 365, String(year));
    }
});

test('well known national days fall on their Bangla dates', () => {
    const days: [[number, number, number], [number, number, number]][] = [
        [[2026, 2, 21], [1432, 11, 8]], // Language Martyrs' Day: 8 Falgun
        [[2026, 3, 26], [1432, 12, 12]], // Independence Day: 12 Choitro
        [[2026, 12, 16], [1433, 9, 1]], // Victory Day: 1 Poush
        [[2026, 5, 8], [1433, 1, 25]], // Rabindranath's birthday: 25 Boishakh
        [[2026, 5, 25], [1433, 2, 11]], // Nazrul's birthday: 11 Joishtho
        [[2026, 2, 14], [1432, 11, 1]], // Pohela Falgun
        [[2026, 10, 17], [1433, 7, 1]], // first of Kartik
    ];
    for (const [[year, month, day], [bengaliYear, bengaliMonth, bengaliDay]] of days) {
        assert.deepEqual(toBangla({ year, month, day }), { year: bengaliYear, month: bengaliMonth, day: bengaliDay }, `${year}-${month}-${day}`);
        assert.deepEqual(toGregorian({ year: bengaliYear, month: bengaliMonth, day: bengaliDay }), { year, month, day });
    }
});

test('every day from 1900 to 2100 converts to Bangla and back to the same day', () => {
    let count = 0;
    let previous: { year: number; month: number; day: number } | null = null;
    for (let moment = Date.UTC(1900, 0, 1); moment <= Date.UTC(2100, 11, 31); moment += 86_400_000) {
        const date = new Date(moment);
        const gregorian = { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
        const bangla = toBangla(gregorian);
        assert.deepEqual(toGregorian(bangla), gregorian, JSON.stringify(gregorian));
        if (previous !== null) {
            const next = bangla.day === 1 ? 'new month' : 'same month';
            const step = bangla.day - previous.day;
            assert.ok(next === 'new month' ? step < 0 : step === 1, JSON.stringify([previous, bangla]));
        }
        previous = bangla;
        count += 1;
    }
    assert.equal(count, 73_414);
});

test('a day that does not exist is refused', () => {
    assert.equal(toGregorian({ year: 1432, month: 11, day: 30 }), null); // Falgun 1432 has 29 days
    assert.notEqual(toGregorian({ year: 1430, month: 11, day: 30 }), null); // Falgun 1430 has 30 days (leap February 2024)
    assert.equal(toGregorian({ year: 1433, month: 7, day: 31 }), null);
    assert.equal(toGregorian({ year: 1433, month: 13, day: 1 }), null);
    assert.equal(toGregorian({ year: 1433, month: 1, day: 0 }), null);
    assert.equal(toGregorian({ year: 100, month: 1, day: 1 }), null);
    assert.equal(isGregorianDate({ year: 2023, month: 2, day: 29 }), false);
    assert.equal(isGregorianDate({ year: 2024, month: 2, day: 29 }), true);
    assert.equal(isGregorianDate({ year: 2026, month: 4, day: 31 }), false);
    assert.equal(isGregorianDate({ year: 1899, month: 12, day: 31 }), false);
});

test('the weekday of a date', () => {
    assert.equal(weekday({ year: 2026, month: 4, day: 14 }), 2); // Tuesday
    assert.equal(weekday({ year: 2000, month: 1, day: 1 }), 6); // Saturday
    assert.equal(weekday({ year: 1971, month: 12, day: 16 }), 4); // Thursday
});

test('phonetic typing writes common words as people expect', () => {
    const words: [string, string][] = [
        ['ami', 'আমি'], ['tumi', 'তুমি'], ['bangla', 'বাংলা'], ['Dhaka', 'ঢাকা'], ['kolom', 'কলম'], ['kaj', 'কাজ'], ['pani', 'পানি'],
        ['amar sOnar bangla', 'আমার সোনার বাংলা'], ['bhalObasi', 'ভালোবাসি'], ['chatro', 'ছাত্র'], ['shikSha', 'শিক্ষা'], ['krriShNo', 'কৃষ্ণ'],
        ['bidzaloy', 'বিদ্যালয়'], ['dhonzobad', 'ধন্যবাদ'], ['kormo', 'কর্ম'], ['rong', 'রং'], ['hOThat``', 'হোঠাৎ'], ['ghORa', 'ঘোড়া'],
        ['boi', 'বৈ'], ['bOi', 'বোই'], ['mou', 'মৌ'], ['ai', 'আই'], ['o', 'অ'], ['O', 'ও'], ['oNgko', 'অঙ্ক'],
    ];
    for (const [roman, bangla] of words) assert.equal(transliterate(roman), bangla.normalize('NFC'), roman);
});

test('phonetic typing keeps spaces, punctuation and other text, and ends a sentence with a danda', () => {
    assert.equal(transliterate('ami bhalO achi. tumi?'), 'আমি ভালো আছি। তুমি?');
    assert.equal(transliterate('ami 2026 sale 3.5 Taka'), 'আমি ২০২৬ সালে ৩.৫ টাকা');
    assert.equal(transliterate('ami 2026', { banglaDigits: false }), 'আমি 2026');
    assert.equal(transliterate('কিছু ১২৩ !'), 'কিছু ১২৩ !');
    assert.equal(transliterate(''), '');
    assert.equal(transliterate('123'), '১২৩');
    assert.equal(transliterate('q w W'), 'q w W'); // letters with no Bangla rule stay as typed
});

test('a backtick ends a conjunct and a capital letter with no rule of its own is read as the small letter', () => {
    assert.equal(transliterate('n`g'), 'নগ');
    assert.equal(transliterate('Ami'), transliterate('ami'));
    assert.equal(transliterate('kk'), 'ক্ক');
    assert.equal(transliterate('ndr'), 'ন্দ্র');
    assert.equal(transliterate('ka^'), 'কাঁ');
    assert.equal(transliterate('duHkho'), 'দুঃখ');
});

test('the output is always in normal Unicode form', () => {
    for (const roman of ['ghORa', 'dhORa', 'dhoRha', 'doya', 'poRaR', 'koyek']) {
        const out = transliterate(roman);
        assert.equal(out, out.normalize('NFC'), roman);
    }
});
