/*
 * The sums of a print bill as they are typed, worked out the way the server does it: whole pages times a price with up
 * to two decimal places, in whole poisha.
 */
import { toAsciiDigits } from '../layouts/digits.ts';
import { decimalText, lineAmount, sumAmounts } from '../layouts/lineTotal.ts';

/** An amount such as `5`, `১২.৫` or `12.50` in poisha; null while it is not one. */
export function poisha(text: string): bigint | null {
    const match = /^([0-9]{1,12})(?:\.([0-9]{1,2}))?$/.exec(toAsciiDigits(text).trim());

    return match ? BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0')) : null;
}

/** A number of pages or items, from 1 to 999999; null otherwise. */
export function wholeCount(text: string): bigint | null {
    const value = toAsciiDigits(text).trim();

    return /^[1-9][0-9]{0,5}$/.test(value) ? BigInt(value) : null;
}

/** A line at a price as it is typed, where the quantity may have decimals (work counted by the hour). */
export function typedAmount(quantity: string, price: string): bigint | null {
    const unit = poisha(price);

    return unit === null ? null : lineAmount(quantity, decimalText(unit));
}

export function lineTotal(quantity: string, price: string): bigint | null {
    const count = wholeCount(quantity);
    const unit = poisha(price);

    return count === null || unit === null ? null : count * unit;
}

/** The bill's total; null while any line lacks a usable quantity or price, or there is no line. */
export function billTotal(rows: { quantity: string; price: string }[]): bigint | null {
    return rows.length === 0 ? null : sumAmounts(rows.map((row) => lineTotal(row.quantity, row.price)));
}
