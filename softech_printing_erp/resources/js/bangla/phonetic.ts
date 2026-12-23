/**
 * Roman letters to Bangla, as a person types them. The rules are a simple scheme of our own, close to
 * what Bangla keyboards in Roman letters usually do but not identical to any one of them, and the page
 * shows every rule. A word is read left to right, longest rule first. A consonant that follows another
 * consonant makes a conjunct ("ক্ষ"). The letter "o" after a consonant is the vowel that every Bangla
 * consonant already carries, so it writes nothing and ends the conjunct. A backtick ends a conjunct too.
 */

const HASANTA = '্';

/** Consonants. Capital letters are the retroflex and other separate sounds. */
export const CONSONANTS: Record<string, string> = {
    kh: 'খ', gh: 'ঘ', Ng: 'ঙ', NG: 'ঞ', ch: 'ছ', jh: 'ঝ', Th: 'ঠ', Dh: 'ঢ', th: 'থ', dh: 'ধ', ph: 'ফ', bh: 'ভ', sh: 'শ', Sh: 'ষ', Rh: 'ঢ়',
    k: 'ক', g: 'গ', c: 'চ', j: 'জ', T: 'ট', D: 'ড', N: 'ণ', t: 'ত', d: 'দ', n: 'ন', p: 'প', f: 'ফ', b: 'ব', v: 'ভ', m: 'ম',
    z: 'য', r: 'র', l: 'ল', S: 'শ', s: 'স', h: 'হ', R: 'ড়', y: 'য়', x: 'ক্স',
};

/** Vowels: the letter used on its own, and the sign used after a consonant. "o" has no sign. */
export const VOWELS: Record<string, [string, string]> = {
    rri: ['ঋ', 'ৃ'], oi: ['ঐ', 'ৈ'], ou: ['ঔ', 'ৌ'], aa: ['আ', 'া'], ii: ['ঈ', 'ী'], ee: ['ঈ', 'ী'], uu: ['ঊ', 'ূ'], oo: ['ঊ', 'ূ'],
    a: ['আ', 'া'], i: ['ই', 'ি'], I: ['ঈ', 'ী'], u: ['উ', 'ু'], U: ['ঊ', 'ূ'], e: ['এ', 'ে'], o: ['অ', ''], O: ['ও', 'ো'],
};

/** Marks that stand on their own and end any conjunct. */
export const MARKS: Record<string, string> = { ng: 'ং', 't``': 'ৎ', H: 'ঃ', '^': 'ঁ' };

const DIGITS = '০১২৩৪৫৬৭৮৯';

type Rule = { kind: 'consonant' | 'vowel' | 'mark'; length: number; key: string };

const LONGEST = Math.max(...[...Object.keys(CONSONANTS), ...Object.keys(VOWELS), ...Object.keys(MARKS)].map((rule) => rule.length));

/** The longest rule that starts the text. */
function rule(text: string): Rule | null {
    for (let length = Math.min(LONGEST, text.length); length > 0; length -= 1) {
        const key = text.slice(0, length);
        if (key in MARKS) return { kind: 'mark', length, key };
        if (key in CONSONANTS) return { kind: 'consonant', length, key };
        if (key in VOWELS) return { kind: 'vowel', length, key };
    }

    return null;
}

/** One run of letters. */
function word(letters: string): string {
    let out = '';
    let afterConsonant = false;
    let at = 0;
    while (at < letters.length) {
        if (letters[at] === '`') {
            afterConsonant = false;
            at += 1;
            continue;
        }
        const rest = letters.slice(at);
        // A capital letter with no rule of its own is read as the small letter.
        const found = rule(rest) ?? (rest[0] !== rest[0].toLowerCase() ? rule(rest[0].toLowerCase() + rest.slice(1)) : null);
        if (found === null) {
            out += letters[at];
            afterConsonant = false;
            at += 1;
            continue;
        }
        at += found.length;
        if (found.kind === 'mark') {
            out += MARKS[found.key];
            afterConsonant = false;
        } else if (found.kind === 'consonant') {
            out += (afterConsonant ? HASANTA : '') + CONSONANTS[found.key];
            afterConsonant = true;
        } else {
            out += VOWELS[found.key][afterConsonant ? 1 : 0];
            afterConsonant = false;
        }
    }

    return out;
}

/**
 * Converts a text. Anything that is not a letter keeps its place, a full stop that ends a sentence
 * becomes "।", and digits become Bangla digits unless asked not to. The result is in normal Unicode form.
 */
export function transliterate(text: string, options: { banglaDigits?: boolean } = {}): string {
    const banglaDigits = options.banglaDigits ?? true;

    return text
        .split(/([A-Za-z`^]+)/)
        .map((chunk, index) => (index % 2 === 1 ? word(chunk) : chunk))
        .join('')
        .replace(/\.(?=\s|$)/g, '।')
        .replace(/[0-9]/g, (digit) => (banglaDigits ? DIGITS[Number(digit)] : digit))
        .normalize('NFC');
}
