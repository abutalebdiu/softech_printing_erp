/**
 * Numbers written as words, in Bangla and English, using the lakh and crore groups that Bangladesh uses
 * for money (1,00,000 is "এক লক্ষ" / "one lakh"). Whole numbers up to 13 digits are supported.
 * Only plain TypeScript that Node can run directly, so the rules can be tested without a browser.
 */

export const MAX_DIGITS = 13;

const BN_UNDER_100 = [
    'শূন্য', 'এক', 'দুই', 'তিন', 'চার', 'পাঁচ', 'ছয়', 'সাত', 'আট', 'নয়',
    'দশ', 'এগারো', 'বারো', 'তেরো', 'চৌদ্দ', 'পনেরো', 'ষোলো', 'সতেরো', 'আঠারো', 'ঊনিশ',
    'বিশ', 'একুশ', 'বাইশ', 'তেইশ', 'চব্বিশ', 'পঁচিশ', 'ছাব্বিশ', 'সাতাশ', 'আটাশ', 'ঊনত্রিশ',
    'ত্রিশ', 'একত্রিশ', 'বত্রিশ', 'তেত্রিশ', 'চৌত্রিশ', 'পঁয়ত্রিশ', 'ছত্রিশ', 'সাঁইত্রিশ', 'আটত্রিশ', 'ঊনচল্লিশ',
    'চল্লিশ', 'একচল্লিশ', 'বিয়াল্লিশ', 'তেতাল্লিশ', 'চুয়াল্লিশ', 'পঁয়তাল্লিশ', 'ছেচল্লিশ', 'সাতচল্লিশ', 'আটচল্লিশ', 'ঊনপঞ্চাশ',
    'পঞ্চাশ', 'একান্ন', 'বাহান্ন', 'তিপ্পান্ন', 'চুয়ান্ন', 'পঞ্চান্ন', 'ছাপ্পান্ন', 'সাতান্ন', 'আটান্ন', 'ঊনষাট',
    'ষাট', 'একষট্টি', 'বাষট্টি', 'তেষট্টি', 'চৌষট্টি', 'পঁয়ষট্টি', 'ছেষট্টি', 'সাতষট্টি', 'আটষট্টি', 'ঊনসত্তর',
    'সত্তর', 'একাত্তর', 'বাহাত্তর', 'তিয়াত্তর', 'চুয়াত্তর', 'পঁচাত্তর', 'ছিয়াত্তর', 'সাতাত্তর', 'আটাত্তর', 'ঊনআশি',
    'আশি', 'একাশি', 'বিরাশি', 'তিরাশি', 'চুরাশি', 'পঁচাশি', 'ছিয়াশি', 'সাতাশি', 'আটাশি', 'ঊননব্বই',
    'নব্বই', 'একানব্বই', 'বিরানব্বই', 'তিরানব্বই', 'চুরানব্বই', 'পঁচানব্বই', 'ছিয়ানব্বই', 'সাতানব্বই', 'আটানব্বই', 'নিরানব্বই',
];

const EN_UNDER_20 = [
    'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen',
    'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

const GROUPS = [
    { size: 10_000_000n, bn: 'কোটি', en: 'crore' },
    { size: 100_000n, bn: 'লক্ষ', en: 'lakh' },
    { size: 1_000n, bn: 'হাজার', en: 'thousand' },
    { size: 100n, bn: 'শত', en: 'hundred' },
] as const;

function englishUnder100(n: number): string {
    if (n < 20) return EN_UNDER_20[n];

    return EN_TENS[Math.floor(n / 10)] + (n % 10 ? '-' + EN_UNDER_20[n % 10] : '');
}

/** The number in Bangla words: 1250 is "এক হাজার দুই শত পঞ্চাশ". */
export function banglaWords(value: bigint): string {
    if (value === 0n) return BN_UNDER_100[0];
    const parts: string[] = [];
    let rest = value;
    for (const group of GROUPS) {
        const count = rest / group.size;
        rest %= group.size;
        if (count > 0n) parts.push(banglaWords(count) + ' ' + group.bn);
    }
    if (rest > 0n) parts.push(BN_UNDER_100[Number(rest)]);

    return parts.join(' ');
}

/** The number in English words, lakh and crore groups: 125000 is "one lakh twenty-five thousand". */
export function englishWords(value: bigint): string {
    if (value === 0n) return EN_UNDER_20[0];
    const parts: string[] = [];
    let rest = value;
    for (const group of GROUPS) {
        const count = rest / group.size;
        rest %= group.size;
        if (count > 0n) parts.push(englishWords(count) + ' ' + group.en);
    }
    if (rest > 0n) parts.push((parts.length > 0 ? 'and ' : '') + englishUnder100(Number(rest)));

    return parts.join(' ');
}

export type Parsed = { ok: true; whole: bigint; fraction: string } | { ok: false; reason: 'empty' | 'format' | 'long' | 'negative' };

/** Reads what a person typed: Bangla or Latin digits, commas and spaces ignored, one decimal point at most. */
export function parseNumber(text: string): Parsed {
    const latin = text.replace(/[০-৯]/g, (digit) => String('০১২৩৪৫৬৭৮৯'.indexOf(digit))).replace(/[\s,]/g, '');
    if (latin === '') return { ok: false, reason: 'empty' };
    if (latin.startsWith('-')) return { ok: false, reason: 'negative' };
    const match = /^(\d+)(?:\.(\d*))?$/.exec(latin);
    if (!match) return { ok: false, reason: 'format' };
    const whole = match[1].replace(/^0+(?=\d)/, '');
    if (whole.length > MAX_DIGITS) return { ok: false, reason: 'long' };

    return { ok: true, whole: BigInt(whole), fraction: match[2] ?? '' };
}

export type Words = { bn: string; en: string };
export type Result = { ok: true; words: Words } | { ok: false; reason: 'empty' | 'format' | 'long' | 'negative' | 'decimals' };

const BN_DIGIT_WORDS = BN_UNDER_100.slice(0, 10);

/** A plain number. Digits after the decimal point are read one by one: 12.50 is "বারো দশমিক পাঁচ শূন্য". */
export function numberToWords(text: string): Result {
    const parsed = parseNumber(text);
    if (!parsed.ok) return parsed;
    if (parsed.fraction.length > 12) return { ok: false, reason: 'long' };
    const digits = [...parsed.fraction].map(Number);

    return {
        ok: true,
        words: {
            bn: banglaWords(parsed.whole) + (digits.length ? ' দশমিক ' + digits.map((digit) => BN_DIGIT_WORDS[digit]).join(' ') : ''),
            en: capital(englishWords(parsed.whole) + (digits.length ? ' point ' + digits.map((digit) => EN_UNDER_20[digit]).join(' ') : '')),
        },
    };
}

/** An amount in taka and poisha, the way it is written on a cheque or a bill: "… টাকা … পয়সা মাত্র". */
export function amountToWords(text: string): Result {
    const parsed = parseNumber(text);
    if (!parsed.ok) return parsed;
    if (parsed.fraction.length > 2) return { ok: false, reason: 'decimals' };
    const poisha = Number(parsed.fraction.padEnd(2, '0'));
    const bn: string[] = [];
    const en: string[] = [];
    if (parsed.whole > 0n || poisha === 0) {
        bn.push(banglaWords(parsed.whole) + ' টাকা');
        en.push(englishWords(parsed.whole) + ' taka');
    }
    if (poisha > 0) {
        bn.push(BN_UNDER_100[poisha] + ' পয়সা');
        en.push((parsed.whole > 0n ? 'and ' : '') + englishUnder100(poisha) + ' poisha');
    }

    return { ok: true, words: { bn: bn.join(' ') + ' মাত্র', en: capital(en.join(' ') + ' only') } };
}

function capital(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1);
}
