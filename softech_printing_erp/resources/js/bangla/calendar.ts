/**
 * The Bangla calendar of Bangladesh, in the form the country has used since 2019: the year starts on
 * 14 April, the first six months (Boishakh to Ashwin) have 31 days, Falgun has 29 days (30 when the
 * February it overlaps has a leap day) and the other months have 30. Dates are whole days, so no time
 * zone is involved. Older printed calendars (before 2019) gave Ashwin 30 days, so a date between
 * mid-September and mid-February can differ by one day from them.
 */

export const MONTHS = [
    { bn: 'বৈশাখ', en: 'Boishakh' }, { bn: 'জ্যৈষ্ঠ', en: 'Joishtho' }, { bn: 'আষাঢ়', en: 'Ashar' }, { bn: 'শ্রাবণ', en: 'Srabon' },
    { bn: 'ভাদ্র', en: 'Bhadro' }, { bn: 'আশ্বিন', en: 'Ashwin' }, { bn: 'কার্তিক', en: 'Kartik' }, { bn: 'অগ্রহায়ণ', en: 'Agrahayan' },
    { bn: 'পৌষ', en: 'Poush' }, { bn: 'মাঘ', en: 'Magh' }, { bn: 'ফাল্গুন', en: 'Falgun' }, { bn: 'চৈত্র', en: 'Choitro' },
] as const;

/** Sunday is 0, the same as JavaScript. */
export const WEEKDAYS = [
    { bn: 'রবিবার', en: 'Sunday' }, { bn: 'সোমবার', en: 'Monday' }, { bn: 'মঙ্গলবার', en: 'Tuesday' }, { bn: 'বুধবার', en: 'Wednesday' },
    { bn: 'বৃহস্পতিবার', en: 'Thursday' }, { bn: 'শুক্রবার', en: 'Friday' }, { bn: 'শনিবার', en: 'Saturday' },
] as const;

export const GREGORIAN_MONTHS = [
    { bn: 'জানুয়ারি', en: 'January' }, { bn: 'ফেব্রুয়ারি', en: 'February' }, { bn: 'মার্চ', en: 'March' }, { bn: 'এপ্রিল', en: 'April' },
    { bn: 'মে', en: 'May' }, { bn: 'জুন', en: 'June' }, { bn: 'জুলাই', en: 'July' }, { bn: 'আগস্ট', en: 'August' },
    { bn: 'সেপ্টেম্বর', en: 'September' }, { bn: 'অক্টোবর', en: 'October' }, { bn: 'নভেম্বর', en: 'November' }, { bn: 'ডিসেম্বর', en: 'December' },
] as const;

/** The Gregorian years a date can be converted for. */
export const FIRST_YEAR = 1900;
export const LAST_YEAR = 2100;

export type GregorianDate = { year: number; month: number; day: number };
export type BanglaDate = { year: number; month: number; day: number };

const DAY = 86_400_000;

export function isLeap(year: number): boolean {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function dayNumber(year: number, month: number, day: number): number {
    return Math.floor(Date.UTC(year, month - 1, day) / DAY);
}

/** The length of each of the twelve months of the Bangla year that begins on 14 April of `startYear`. */
export function monthLengths(startYear: number): number[] {
    return [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, isLeap(startYear + 1) ? 30 : 29, 30];
}

/** Whether the day exists: February 30 and 31 April are not dates. */
export function isGregorianDate({ year, month, day }: GregorianDate): boolean {
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
    if (year < FIRST_YEAR || year > LAST_YEAR || month < 1 || month > 12 || day < 1) return false;

    return day <= [31, isLeap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

export function weekday(date: GregorianDate): number {
    return new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
}

export function toBangla(date: GregorianDate): BanglaDate {
    const startYear = date.month > 4 || (date.month === 4 && date.day >= 14) ? date.year : date.year - 1;
    let offset = dayNumber(date.year, date.month, date.day) - dayNumber(startYear, 4, 14);
    const lengths = monthLengths(startYear);
    let month = 0;
    while (offset >= lengths[month]) {
        offset -= lengths[month];
        month += 1;
    }

    return { year: startYear - 593, month: month + 1, day: offset + 1 };
}

/** Null when the month or day does not exist in that Bangla year, or the year is outside the supported range. */
export function toGregorian(date: BanglaDate): GregorianDate | null {
    const startYear = date.year + 593;
    if (!Number.isInteger(date.year) || !Number.isInteger(date.month) || !Number.isInteger(date.day)) return null;
    // A Bangla year starts in April of the year before the one most of it falls in, so 1899 can still reach January 1900.
    if (startYear < FIRST_YEAR - 1 || startYear > LAST_YEAR || date.month < 1 || date.month > 12) return null;
    const lengths = monthLengths(startYear);
    if (date.day < 1 || date.day > lengths[date.month - 1]) return null;
    const before = lengths.slice(0, date.month - 1).reduce((sum, length) => sum + length, 0);
    const moment = new Date((dayNumber(startYear, 4, 14) + before + date.day - 1) * DAY);
    const result = { year: moment.getUTCFullYear(), month: moment.getUTCMonth() + 1, day: moment.getUTCDate() };

    return isGregorianDate(result) ? result : null;
}
