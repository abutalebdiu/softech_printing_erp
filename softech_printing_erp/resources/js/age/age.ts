/* Age on a given date, as job circulars count it. Dates are calendar days (midnight UTC), so no clock can shift them. */

export type Age = { years: number; months: number; days: number; totalMonths: number; totalDays: number };
export type Standing = 'within' | 'under' | 'over';

const day = 86_400_000;

/** A `YYYY-MM-DD` field, or null when it is empty, unfinished or not a real day. */
export function parseDay(value: string): Date | null {
    const found = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!found) return null;
    const [year, month, date] = [Number(found[1]), Number(found[2]), Number(found[3])];
    const parsed = new Date(Date.UTC(year, month - 1, date));

    return year >= 1900 && year <= 2200 && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === date ? parsed : null;
}

/** The same day some months later; the end of the month where that month is shorter. */
export function addMonths(from: Date, months: number): Date {
    const end = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + months + 1, 0));

    return new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), Math.min(from.getUTCDate(), end.getUTCDate())));
}

/** Whole years, months and days from birth to a date; null when the date is before the birth. */
export function ageOn(birth: Date, on: Date): Age | null {
    if (on < birth) return null;
    let months = (on.getUTCFullYear() - birth.getUTCFullYear()) * 12 + on.getUTCMonth() - birth.getUTCMonth();
    if (addMonths(birth, months) > on) months -= 1;

    return {
        years: Math.floor(months / 12),
        months: months % 12,
        days: Math.round((on.getTime() - addMonths(birth, months).getTime()) / day),
        totalMonths: months,
        totalDays: Math.round((on.getTime() - birth.getTime()) / day),
    };
}

/**
 * Against an age limit: "not under `min` and not over `max`" on that date. Exactly `max` years on the day is still
 * within; a day more is over.
 */
export function standing(birth: Date, on: Date, min: number, max: number): Standing {
    if (on < addMonths(birth, min * 12)) return 'under';

    return on > addMonths(birth, max * 12) ? 'over' : 'within';
}
