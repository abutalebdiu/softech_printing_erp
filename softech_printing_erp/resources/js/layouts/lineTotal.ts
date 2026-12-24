/*
 * The amount for one service line, worked out the way the server does it: the quantity (up to three decimal places)
 * times the unit price, rounded half up to whole poisha. Everything is whole numbers, so no amount is ever a float.
 */

/** The quantity in thousandths, or null when it is not a positive number of at most six whole digits and three decimals. */
export function thousandths(quantity: string): bigint | null {
    const input = quantity.trim().replace(/[০-৯]/g, (digit) => String('০১২৩৪৫৬৭৮৯'.indexOf(digit)));
    if (!/^[0-9]{1,6}(?:\.[0-9]{1,3})?$/.test(input)) return null;
    const [whole, fraction = ''] = input.split('.');
    const value = BigInt(whole + fraction.padEnd(3, '0'));

    return value === 0n ? null : value;
}

/** Poisha for a quantity and a unit price such as `12.50`, or null while the quantity is not usable. */
export function lineAmount(quantity: string, price: string): bigint | null {
    const parts = thousandths(quantity);

    return parts === null ? null : (BigInt(price.replace('.', '')) * parts + 500n) / 1000n;
}

/** Adds the amounts; one unusable line makes the whole total unknown (null). */
export function sumAmounts(amounts: (bigint | null)[]): bigint | null {
    return amounts.reduce<bigint | null>((sum, amount) => sum === null || amount === null ? null : sum + amount, 0n);
}

/** Poisha as `taka.poisha` text, for example 1250n becomes `12.50`. */
export function decimalText(amount: bigint): string {
    return `${amount / 100n}.${String(amount % 100n).padStart(2, '0')}`;
}
