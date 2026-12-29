/**
 * M09 voter slip: decodes the Bangla text of the Election Commission's PDF voter lists.
 *
 * The Commission's lists are made with a custom TrueType font ("Bangla") that has no proper Unicode mapping for
 * most conjuncts, and the text is stored in the order the glyphs are drawn: a vowel sign such as ি or ে comes
 * before the letter it belongs to, and the r-mark (র্) comes after the letter it sits on. PDF.js hands back the
 * letters it knows as Bangla and every other glyph as the character whose code is the glyph's number in the font.
 * So the table below is keyed by glyph number. It was read off the shapes of the glyphs in the font and checked
 * against words that repeat in a list (জন্ম, মুন্সীগঞ্জ, ব্যবসা, মোল্লা, ওয়ার্ড). Glyphs not in the table are not
 * guessed: they become the missing-character mark U+FFFD, so the row that holds one is left out and counted.
 *
 * Pure text in, text out: no value import from another file, so it is tested in Node with invented text only.
 */
type Kind = 'C' | 'H' | 'Y' | 'REPH' | 'PRE';
type Glyph = { text: string; kind: Kind };

const C = (text: string): Glyph => ({ text, kind: 'C' });

/** Glyph number (as a character code) to what it means. Conjuncts and consonant-with-vowel-sign glyphs are kind C. */
const GLYPHS: Record<number, Glyph> = {
    207: { text: 'ে', kind: 'PRE' }, 208: { text: 'ৈ', kind: 'PRE' },
    206: { text: '', kind: 'REPH' }, 203: { text: '্য', kind: 'Y' }, 140: { text: 'ন্', kind: 'H' },
    145: { text: 'ম্', kind: 'H' }, 148: { text: 'ল্', kind: 'H' },
    // A ন with its hasanta standing alone, before a space or a mark.
    162: C('ন্'),
    221: C('ক্ব'), 306: C('প্প'), 307: C('প্ন'),
    297: C('ন্স'), 253: C('ঞ্জ'), 366: C('স্ব'), 293: C('ন্ম'), 332: C('ল্ল'), 276: C('ত্র'), 246: C('জ্র'), 279: C('দ্দ'),
    344: C('শ্র'), 290: C('ন্ত'), 314: C('ব্দ'), 245: C('জ্জ'), 303: C('ন্য'), 215: C('ক্ত'), 234: C('ঙ্গ'), 296: C('ন্ন'),
    316: C('ব্ব'), 259: C('ড্র'), 308: C('প্র'), 275: C('ত্ত'), 251: C('ঞ্চ'), 361: C('স্ত'), 281: C('দ্র'), 317: C('ব্র'),
    369: C('স্ত্র'), 347: C('শ্ব'), 350: C('ষ্ট'), 217: C('ক্ষ'), 345: C('শ্য'), 305: C('প্ল'), 360: C('স্ট'), 326: C('ম্র'),
    368: C('স্র'), 354: C('ষ্ট্র'), 327: C('ম্ম'), 324: C('ম্ব'), 209: C('ক্ক'),
    419: C('কু'), 385: C('রু'), 384: C('সু'), 383: C('নু'), 387: C('দু'), 388: C('শু'), 390: C('হু'), 389: C('হৃ'),
};

const isConsonant = (code: number) => (code >= 0x0995 && code <= 0x09b9) || code === 0x09ce || code === 0x09dc || code === 0x09dd || code === 0x09df;

function classify(char: string): Glyph {
    const code = char.codePointAt(0) ?? 0;
    const known = GLYPHS[code];
    if (known) return known;
    if (code === 0x09bf || code === 0x09c7 || code === 0x09c8) return { text: char, kind: 'PRE' };
    if (isConsonant(code)) return C(char);
    // Any other glyph of the font that is not in the table came back as a Latin character: it is not guessed.
    if (code >= 0x80 && code <= 0x24f) return { text: '\ufffd', kind: 'Y' };

    return { text: char, kind: 'Y' };
}

/**
 * True when the "father" labels of a list are stored in drawing order (িপতা:) and not in reading order (পিতা:).
 * Decoding must only run on such text: text that is already in reading order would be scrambled by it.
 */
export function isDrawingOrder(texts: string[]): boolean {
    let drawing = 0;
    let reading = 0;
    for (const text of texts) {
        if (/^ি\s*পতা\s*:/.test(text)) drawing++;
        else if (/^পিতা\s*:/.test(text)) reading++;
    }

    return drawing > reading;
}

/** True when a text looks like it came from this font: it holds glyph numbers from the table. */
export function hasEcGlyphs(text: string): boolean {
    for (const char of text) {
        const code = char.codePointAt(0) ?? 0;
        if (GLYPHS[code] && code >= 0x80) return true;
    }

    return false;
}

/**
 * Puts the text of one line cell in reading order. A vowel sign drawn first (ি ে ৈ) goes after the letters it belongs
 * to, a half-form joins the next letter, and the r-mark drawn last goes first. The moon-dot (ঁ), drawn before the
 * vowel sign written beside the letter (খ ঁ া), goes after it. Anything that cannot be placed (a vowel sign with no
 * letter, a r-mark with none) becomes U+FFFD.
 */
export function decodeEcText(input: string): string {
    const tokens = Array.from(input, classify);
    const count = tokens.length;
    let out = '';
    let at = 0;

    const cluster = (from: number): { text: string; next: number; ok: boolean } => {
        let text = '';
        let index = from;
        while (index < count && tokens[index].kind === 'H') text += tokens[index++].text;
        if (index < count && tokens[index].kind === 'C') {
            text += tokens[index++].text;
            while (index < count && tokens[index].kind === 'Y' && tokens[index].text === '্য') text += tokens[index++].text;

            return { text, next: index, ok: true };
        }

        return { text, next: index, ok: false };
    };

    while (at < count) {
        const token = tokens[at];
        if (token.kind === 'PRE' || token.kind === 'H' || token.kind === 'C') {
            const sign = token.kind === 'PRE' ? token.text : '';
            const found = cluster(token.kind === 'PRE' ? at + 1 : at);
            if (!found.ok) {
                out += '\ufffd';
                at = Math.max(found.next, at + 1);
                continue;
            }
            let next = found.next;
            let reph = '';
            if (next < count && tokens[next].kind === 'REPH') {
                reph = 'র্';
                next++;
            }
            out += reph + found.text + sign;
            at = next;
        } else if (token.kind === 'REPH') {
            out += '\ufffd';
            at++;
        } else {
            out += token.text;
            at++;
        }
    }

    return out.replace(/\u0981([\u09be-\u09cc\u09d7])/g, '$1\u0981').normalize('NFC');
}
