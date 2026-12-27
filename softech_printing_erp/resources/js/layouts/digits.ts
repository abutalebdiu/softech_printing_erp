/* Numbers typed with Bangla digits, read the same way as ASCII ones. */

export function toAsciiDigits(text: string): string {
    return text.replace(/[০-৯]/g, (digit) => String('০১২৩৪৫৬৭৮৯'.indexOf(digit)));
}

/** A count such as pages or copies, as the server will read it: `৩`, `03` and `3` are all `3`. Empty stays empty. */
export function countText(text: string): string {
    const ascii = toAsciiDigits(text).trim();

    return /^[0-9]+$/.test(ascii) ? String(Number(ascii)) : ascii;
}
