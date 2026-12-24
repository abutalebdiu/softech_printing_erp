/*
 * Small helpers that make every form behave the same way: the wording of the browser's own "fill in this field"
 * messages in the page's language, and the note that explains the star on required fields. The code that attaches
 * them to the page is in installFormAids.ts; this file has no page access, so it can be tested on its own.
 */

export type Locale = 'bn' | 'en';

/** The parts of a form control that decide what is wrong with it. */
export type ControlState = {
    type: string;
    tagName: string;
    minLength: number;
    maxLength: number;
    min: string;
    max: string;
    title: string;
    validity: {
        valueMissing: boolean;
        typeMismatch: boolean;
        patternMismatch: boolean;
        tooLong: boolean;
        tooShort: boolean;
        rangeUnderflow: boolean;
        rangeOverflow: boolean;
        stepMismatch: boolean;
        badInput: boolean;
    };
};

export const formCopy = {
    bn: {
        required: 'এই ঘরটি পূরণ করুন।', requiredBox: 'এগিয়ে যেতে এই ঘরে টিক দিন।', requiredChoice: 'একটি বিকল্প বেছে নিন।', requiredFile: 'একটি ফাইল বাছুন।',
        email: 'সঠিক ইমেইল ঠিকানা লিখুন, যেমন name@example.com।', url: 'সঠিক ওয়েব ঠিকানা লিখুন, যেমন https://example.com।', wrongType: 'এই মানটি সঠিক নয়।',
        tooShort: 'কমপক্ষে :limit অক্ষর লিখুন।', tooLong: 'সর্বোচ্চ :limit অক্ষর লেখা যায়।', pattern: 'লেখার ধরন সঠিক নয়।',
        dateFrom: 'তারিখ :limit বা তার পরের হতে হবে।', dateUntil: 'তারিখ :limit বা তার আগের হতে হবে।',
        atLeast: 'মান কমপক্ষে :limit হতে হবে।', atMost: 'মান সর্বোচ্চ :limit হতে পারে।', step: 'এই মানটি সঠিক নয়, আবার লিখুন।', bad: 'মানটি বোঝা যায়নি, আবার লিখুন।',
        note: '* চিহ্নিত ঘর আবশ্যিক।',
    },
    en: {
        required: 'Fill in this field.', requiredBox: 'Tick this box to continue.', requiredChoice: 'Choose an option.', requiredFile: 'Choose a file.',
        email: 'Enter a valid email address, such as name@example.com.', url: 'Enter a valid web address, such as https://example.com.', wrongType: 'This value is not valid.',
        tooShort: 'Use at least :limit characters.', tooLong: 'Use at most :limit characters.', pattern: 'The format is not correct.',
        dateFrom: 'The date must be :limit or later.', dateUntil: 'The date must be :limit or earlier.',
        atLeast: 'The value must be at least :limit.', atMost: 'The value must be at most :limit.', step: 'This value is not valid, enter it again.', bad: 'This value was not understood, enter it again.',
        note: 'Fields marked * are required.',
    },
};

function digits(value: number, locale: Locale): string {
    return new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(value);
}

/** A date or number limit as a person reads it: `2026-12-24` becomes a date in the page's language. */
function limitText(control: ControlState, value: string, locale: Locale): string {
    if (['date', 'datetime-local'].includes(control.type)) {
        const day = new Date(value.slice(0, 10) + 'T00:00:00Z');
        if (!Number.isNaN(day.getTime())) return new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeZone: 'UTC' }).format(day);
    }
    const number = Number(value);

    return control.type === 'number' && Number.isFinite(number) ? digits(number, locale) : value;
}

/**
 * What to tell the person about the first thing wrong with a control, in their language. It replaces the browser's
 * own text, which follows the browser's language rather than the page's. Null when nothing is wrong.
 */
export function validityMessage(control: ControlState, locale: Locale): string | null {
    const words = formCopy[locale];
    const state = control.validity;
    const fill = (text: string, limit: string) => text.replace(':limit', limit);

    if (state.valueMissing) {
        if (control.type === 'checkbox') return words.requiredBox;
        if (control.type === 'radio' || control.tagName === 'SELECT') return words.requiredChoice;
        if (control.type === 'file') return words.requiredFile;

        return words.required;
    }
    if (state.typeMismatch) return control.type === 'email' ? words.email : control.type === 'url' ? words.url : words.wrongType;
    if (state.tooShort) return fill(words.tooShort, digits(control.minLength, locale));
    if (state.tooLong) return fill(words.tooLong, digits(control.maxLength, locale));
    if (state.patternMismatch) return control.title !== '' ? control.title : words.pattern;
    if (state.rangeUnderflow) return fill(['date', 'datetime-local'].includes(control.type) ? words.dateFrom : words.atLeast, limitText(control, control.min, locale));
    if (state.rangeOverflow) return fill(['date', 'datetime-local'].includes(control.type) ? words.dateUntil : words.atMost, limitText(control, control.max, locale));
    if (state.stepMismatch) return words.step;
    if (state.badInput) return words.bad;

    return null;
}
