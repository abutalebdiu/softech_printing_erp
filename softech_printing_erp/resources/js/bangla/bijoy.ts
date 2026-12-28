/**
 * Bangla typed for the Bijoy fonts (SutonnyMJ and the other "MJ" fonts), and the same text in Unicode.
 *
 * A Bijoy font draws Bangla shapes where another font has Latin letters, so its text is a row of shapes in the order
 * they are drawn: a sign that stands before a letter is typed before it, and the reph after it. The table was read from
 * the shapes of SutonnyMJ itself. It converts letters only; it cannot tell which words of a Bijoy text were set in an
 * English font.
 */

const HASANTA = '্';
const CONSONANT = '[\\u0995-\\u09B9\\u09DC\\u09DD\\u09DFৎ]';
const CLUSTER = `${CONSONANT}(?:\\u200D?${HASANTA}${CONSONANT})*`;

/** Vowels and consonants, with the shape of each. */
const LETTERS: Record<string, string> = {
    'অ': 'A', 'আ': 'Av', 'ই': 'B', 'ঈ': 'C', 'উ': 'D', 'ঊ': 'E', 'ঋ': 'F', 'এ': 'G', 'ঐ': 'H', 'ও': 'I', 'ঔ': 'J',
    'ক': 'K', 'খ': 'L', 'গ': 'M', 'ঘ': 'N', 'ঙ': 'O', 'চ': 'P', 'ছ': 'Q', 'জ': 'R', 'ঝ': 'S', 'ঞ': 'T', 'ট': 'U',
    'ঠ': 'V', 'ড': 'W', 'ঢ': 'X', 'ণ': 'Y', 'ত': 'Z', 'থ': '_', 'দ': '`', 'ধ': 'a', 'ন': 'b', 'প': 'c', 'ফ': 'd',
    'ব': 'e', 'ভ': 'f', 'ম': 'g', 'য': 'h', 'র': 'i', 'ল': 'j', 'শ': 'k', 'ষ': 'l', 'স': 'm', 'হ': 'n',
    '\u09DC': 'o', '\u09DD': 'p', '\u09DF': 'q', 'ৎ': 'r',
};

/** Conjuncts the font draws as one shape, or (the last four) as a fixed pair of shapes. */
const LIGATURES: Record<string, string> = {
    'ক্ক': '°', 'ক্ট': '±', 'ক্ষ্ম': '²', 'ক্ত': '³', 'ক্ম': '´', 'ক্র': 'µ', 'ক্ষ': '¶', 'ক্স': '·', 'গ্গ': '¹', 'গ্দ': 'º',
    'গ্ধ': '»', 'ঙ্ক': '¼', 'ঙ্গ': '½', 'জ্জ': '¾', 'জ্ঝ': 'À', 'জ্ঞ': 'Á', 'ঞ্চ': 'Â', 'ঞ্ছ': 'Ã', 'ঞ্জ': 'Ä', 'ঞ্ঝ': 'Å',
    'ট্ট': 'Æ', 'ড্ড': 'Ç', 'ণ্ট': 'È', 'ণ্ঠ': 'É', 'ত্ত': 'Ë', 'ত্থ': 'Ì', 'ত্র': 'Î', 'দ্দ': 'Ï', 'ণ্ড': 'Ð', 'দ্ধ': '×',
    'দ্ব': 'Ø', 'দ্ম': 'Ù', 'ন্ঠ': 'Ú', 'ন্ড': 'Û', 'ন্ধ': 'Ü', 'ন্স': 'Ý', 'প্ট': 'Þ', 'প্ত': 'ß', 'প্প': 'à', 'প্স': 'á',
    'ব্জ': 'â', 'ব্দ': 'ã', 'ব্ধ': 'ä', 'ভ্র': 'å', 'ম্ফ': 'ç', 'ল্ক': 'é', 'ল্গ': 'ê', 'ল্ট': 'ë', 'ল্ড': 'ì', 'ল্প': 'í',
    'ল্ফ': 'î', 'শ্চ': 'ð', 'শ্ছ': 'ñ', 'ষ্ণ': 'ò', 'ষ্ট': 'ó', 'ষ্ঠ': 'ô', 'ষ্ফ': 'õ', 'স্খ': 'ö', 'স্ট': '÷', 'স্ফ': 'ù',
    'হ্ন': 'ý', 'হ্ম': 'þ',
    'হ্ণ': 'nè', 'ণ্ণ': 'Yè', 'ক্ষ্ণ': '¶è', 'ব্ব': 'eŸ',
};

/** Shapes that are only ever read, never written: other forms of a letter or sign, and marks. */
const OTHER_SHAPES: Record<string, string> = {
    '0': '০', '1': '১', '2': '২', '3': '৩', '4': '৪', '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯',
    's': 'ং', 't': 'ঃ', 'u': 'ঁ', 'v': 'া', 'x': 'ী', 'y': 'ু', 'z': 'ু', '–': 'ু', 'æ': 'ু', '~': 'ূ', '‚': 'ূ', 'ƒ': 'ূ',
    '„': 'ৃ', '…': 'ৃ', 'Š': 'ৗ', '|': '।', '\\': '॥', '$': '৳',
    '¸': 'গু', 'ï': 'শু', 'û': 'হু', 'ü': 'হৃ', 'ÿ': 'ক্ষ', 'Œ': 'ক্র', '‹': 'ক', 'ú': 'প', 'Ÿ': 'ব', '—': '\u09DC',
    // Half letters, which join the letter that follows.
    '•': 'ঙ্', '”': 'চ্', '™': 'দ্', '˜': 'দ্', 'š': 'ন্', '›': 'ন্', '¤': 'ম্', '®': 'ষ্', '¯': 'স্',
    // Signs written under or after a letter.
    'ª': '্র', '«': '্র', 'Ö': '্র', '¬': '্ল', 'ø': '্ল', '^': '্ব', '¡': '্ব', '¦': '্ব', '¥': '্ম', '§': '্ম',
    'œ': '্ন', 'è': '্ন', '¢': '্ভ', '£': '্ভ্র', '¿': '্ত্র', 'Í': '্ত', '’': '্থ', '‘': '্তু',
    'Ñ': '—', 'Ò': '“', 'Ó': '”', 'Ô': '‘', 'Õ': '’',
};

/** Markers for what has to move once all the shapes are read. */
const REPH = '\uE000';
const YA = '\uE001';
/** A hasanta the typist asked for with &. */
const OPEN = '\uE005';
const BEFORE: Record<string, string> = { '\uE002': 'ি', '\uE003': 'ে', '\uE004': 'ৈ' };
const MOVING: Record<string, string> = { '©': REPH, '¨': YA, '&': OPEN, 'w': '\uE002', '†': '\uE003', '‡': '\uE003', '‰': '\uE004', 'ˆ': '\uE004' };

/** What is read from two shapes together. */
const PAIRS = new Map<string, string>([
    ['Av', 'আ'],
    ...Object.entries(LIGATURES).filter(([, shape]) => shape.length === 2).map(([letters, shape]): [string, string] => [shape, letters]),
]);

const SHAPES = new Map<string, string>(Object.entries({
    ...Object.fromEntries([...Object.entries(LETTERS), ...Object.entries(LIGATURES)]
        .filter(([, shape]) => shape.length === 1).map(([letters, shape]) => [shape, letters])),
    ...OTHER_SHAPES,
    ...MOVING,
}));

/** What Windows-1252 has at 0x80 to 0x9F, for text that arrives with those byte values instead. */
const WINDOWS_1252 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F\u0090‘’“”•–—˜™š›œ\u009DžŸ';

export function toUnicode(text: string): string {
    const source = text.replace(/[\u0080-\u009F]/g, (byte) => WINDOWS_1252[byte.charCodeAt(0) - 0x80]);
    let read = '';
    for (let index = 0; index < source.length; index++) {
        const pair = PAIRS.get(source.slice(index, index + 2));
        read += pair ?? SHAPES.get(source[index]) ?? source[index];
        if (pair !== undefined) {
            index++;
        }
    }

    return read
        // A half letter and a joining sign both bring a hasanta.
        .replace(/্{2,}/g, HASANTA)
        // Where Unicode would join the two letters on its own, a non-joiner keeps the hasanta the typist asked for.
        .replace(new RegExp(`(${CONSONANT})${OPEN}(?=(${CONSONANT}))`, 'g'), (_, first: string, second: string) =>
            first + (shapes([first, second]).includes('&') ? HASANTA : HASANTA + '\u200C'))
        .replaceAll(OPEN, HASANTA)
        // র with য-ফলা is not a reph; the joiner keeps them apart.
        .replaceAll('র' + YA, 'র\u200D্য')
        .replaceAll(YA, '্য')
        // The reph was drawn after its letter and is said before it.
        .replace(new RegExp(`(${CLUSTER})([া-ৌৗঁ]*)${REPH}`, 'g'), 'র্$1$2')
        .replaceAll(REPH, 'র্')
        .replace(new RegExp(`([\\uE002-\\uE004])(${CLUSTER}|[অএ](?:্য)?)`, 'g'), (_, sign: string, letters: string) => letters + BEFORE[sign])
        .replace(/[\uE002-\uE004]/g, (sign) => BEFORE[sign])
        .replace(/ঁ([া-ৌৗ])/g, '$1ঁ')
        // Joins the two halves of ো and ৌ.
        .normalize('NFC');
}

/** Letters that are drawn as a half shape when another letter joins them from beside or below. */
const HALVES: Record<string, string> = { 'ঙ': '•', 'চ': '”', 'দ': '˜', 'ন': '›', 'ম': '¤', 'ষ': '®', 'স': '¯' };

function takesHalf(letter: string, next: string | undefined): boolean {
    if (!(letter in HALVES) || next === undefined || next === 'য' || next === 'র' || next === 'ন') {
        return false;
    }

    return ['ম', 'ষ', 'স'].includes(letter) || !['ব', 'ম', 'ল'].includes(next);
}

function halfShape(letter: string, next: string): string {
    if (letter === 'ন' && (next === 'ত' || next === 'থ')) {
        return 'š';
    }

    return letter === 'দ' && next === 'ভ' ? '™' : HALVES[letter];
}

/** Shapes that exist only after a particular half letter. */
function afterHalf(half: string, letters: string): string | undefined {
    if ((half === 'ন' || half === 'স') && (letters === 'ত্র' || letters === 'ত' || letters === 'থ')) {
        return { 'ত্র': '¿', 'ত': 'Í', 'থ': '’' }[letters];
    }
    if ((half === 'দ' || half === 'ম') && (letters === 'ভ্র' || letters === 'ভ')) {
        return letters === 'ভ' ? '¢' : '£';
    }
    if ((half === 'স' || half === 'ষ') && (letters === 'ক্র' || letters === 'ক')) {
        return letters === 'ক' ? '‹' : 'Œ';
    }

    return undefined;
}

/** The sign form of a letter that follows another one, or undefined when it has none. */
function joined(letter: string, before: string, half: boolean): string | undefined {
    switch (letter) {
        case 'য': return '¨';
        case 'র': return ['গ', 'প', 'শ'].includes(before) ? 'Ö' : ['ন', 'ফ'].includes(before) ? '«' : 'ª';
        case 'ব': return half || before === 'ম' || before === 'স' ? '^' : ['ন', 'ল', 'শ', 'ষ', 'হ'].includes(before) ? '¦' : '¡';
        case 'ম': return half ? '§' : '¥';
        case 'ন': return 'œ';
        case 'ল': return ['ক', 'গ', 'ফ', 'হ'].includes(before) ? '¬' : 'ø';
        default: return undefined;
    }
}

/** The shapes of one consonant or conjunct, without its vowel sign. */
function shapes(letters: string[]): string[] {
    const drawn: string[] = [];
    let half = false;
    for (let index = 0; index < letters.length;) {
        const before = letters[index - 1];
        const pair = half ? afterHalf(before, letters.slice(index, index + 2).join(HASANTA)) : undefined;
        if (pair !== undefined && index + 1 < letters.length) {
            drawn.push(pair);
            index += 2;
            half = false;

            continue;
        }
        let length = letters.length - index;
        while (length > 1 && !(letters.slice(index, index + length).join(HASANTA) in LIGATURES)) {
            length--;
        }
        if (length > 1) {
            drawn.push(LIGATURES[letters.slice(index, index + length).join(HASANTA)]);
            index += length;
            half = false;

            continue;
        }
        const letter = letters[index];
        const sign = half ? afterHalf(before, letter) : undefined;
        const form = sign ?? (index > 0 ? joined(letter, before, half) : undefined);
        if (form !== undefined) {
            drawn.push(form);
            half = false;
        } else {
            // Without a shape of its own for this pair, the hasanta is shown.
            if (index > 0 && !half) {
                drawn.push('&');
            }
            half = takesHalf(letter, letters[index + 1]);
            drawn.push(half ? halfShape(letter, letters[index + 1]) : LETTERS[letter]);
        }
        index++;
    }

    return drawn;
}

/** A consonant or conjunct with its signs, in the order Bijoy draws them. */
function syllable(reph: boolean, letters: string[], sign: string, atWordStart: boolean): string {
    const drawn = shapes(letters);
    const last = letters[letters.length - 1];
    const single = letters.length === 1;
    const rounded = last === 'র';
    let before = '';
    let after = '';
    if (sign === 'ি') {
        before = 'w';
    } else if (sign === 'ে') {
        before = atWordStart ? '†' : '‡';
    } else if (sign === 'ৈ') {
        before = atWordStart ? '‰' : 'ˆ';
    } else if (sign === 'া') {
        after = 'v';
    } else if (sign === 'ী') {
        after = 'x';
    } else if (sign === 'ু') {
        if (single && (last === 'গ' || last === 'শ' || last === 'হ')) {
            drawn[0] = { 'গ': '¸', 'শ': 'ï', 'হ': 'û' }[last];
        } else if (drawn[drawn.length - 1] === 'Í' && letters[letters.length - 2] === 'স') {
            drawn[drawn.length - 1] = '‘';
        } else {
            after = rounded || drawn[drawn.length - 1] === 'Í' ? 'æ' : last === 'ক' || last === 'ফ' ? 'z' : 'y';
        }
    } else if (sign === 'ূ') {
        after = rounded ? 'ƒ' : '~';
    } else if (sign === 'ৃ') {
        if (single && last === 'হ') {
            drawn[0] = 'ü';
        } else {
            after = '„';
        }
    }
    if (reph) {
        // The reph sits on the letter, so it comes before a য-ফলা.
        drawn.splice(drawn[drawn.length - 1] === '¨' ? drawn.length - 1 : drawn.length, 0, '©');
    }

    return before + drawn.join('') + after;
}

/** Signs a Bijoy font would draw as Bangla, replaced by ones it draws as they are meant. */
const SIGNS: Record<string, string> = {
    '“': 'Ò', '”': 'Ó', '‘': 'Ô', '’': 'Õ', '—': 'Ñ', '–': '-', '…': '...', '‚': ',', '„': 'Ò', '©': '(c)', '®': '(R)',
    '™': '(TM)', '•': '*', '·': '.', '×': 'x', '÷': '/', '±': '+/-', '¼': '1/4', '½': '1/2', '¾': '3/4',
};

/** Bangla characters that are left once the consonants have been written. */
const REMAINING: Record<string, string> = {
    'ং': 's', 'ঃ': 't', 'ঁ': 'u', 'া': 'v', 'ি': 'w', 'ী': 'x', 'ু': 'y', 'ূ': '~', 'ৃ': '„', 'ে': '†', 'ৈ': '‰', 'ৗ': 'Š',
    '্': '&', '।': '|', '॥': '\\', '৳': '$', '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7',
    '৮': '8', '৯': '9',
};

export function toBijoy(text: string): string {
    const source = text.normalize('NFC')
        // য়, ড় and ঢ় are one shape each.
        .replaceAll('\u09A1\u09BC', '\u09DC').replaceAll('\u09A2\u09BC', '\u09DD').replaceAll('\u09AF\u09BC', '\u09DF')
        .replaceAll('অা', 'আ')
        .replaceAll('ত্\u200D', 'ৎ')
        // Two-part vowel signs are drawn on both sides.
        .replaceAll('ো', 'ো'.normalize('NFD')).replaceAll('ৌ', 'ৌ'.normalize('NFD'))
        .replace(/[“”‘’—–…‚„©®™•·×÷±¼½¾]/g, (sign) => SIGNS[sign])
        // অ্যা and এ্যা: the য-ফলা of a vowel.
        .replace(/([অএ])্য/g, '$1¨');
    const pattern = new RegExp(`(র্(?=${CONSONANT}))?(${CLUSTER})(্(?!${CONSONANT})\\u200C?)?([ািীুূৃেৈ]?)(ৗ?)(ঁ?)`, 'g');

    return source
        .replace(pattern, (_match: string, reph: string | undefined, cluster: string, open: string | undefined,
            sign: string, au: string, nasal: string, offset: number) => {
            const previous = source[offset - 1] ?? ' ';
            const atWordStart = !/[\u0981-\u09E3\u09F0\u09F1\u200C\u200D]/.test(previous);

            return syllable(reph !== undefined, cluster.replaceAll('\u200D', '').split(HASANTA), sign, atWordStart)
                + (au ? 'Š' : '') + (nasal ? 'u' : '') + (open ? '&' : '');
        })
        .replace(/[অআইঈউঊঋএঐওঔ]/g, (vowel) => LETTERS[vowel])
        .replace(/[ংঃঁািীুূৃেৈৗ্।॥৳০-৯]/g, (character) => REMAINING[character])
        .replace(/[\u200C\u200D]/g, '');
}

/** Whether the text holds letters, numbers or signs that a Bijoy font would turn into Bangla shapes. */
export function hasOtherScript(text: string): boolean {
    return /[A-Za-z0-9@^_`~&$|\\]/.test(text);
}
