/**
 * "Only for this purpose, on this date", written across an ID copy before it leaves the shop, so that it is harder to
 * use for something else. The words are drawn into the copy itself. No browser code is needed to make the words.
 */
export const purposeLimit = 40;

/** The two lines of the stamp, or null until both a purpose and a real date are given. */
export function stampLines(label: string, purpose: string, day: string, locale: 'bn' | 'en'): string[] | null {
    const words = purpose.replace(/\s+/g, ' ').trim();
    const date = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(day);
    if (!words || !date) return null;
    const written = date[3] + '/' + date[2] + '/' + date[1];

    return [label + ': ' + words, locale === 'bn' ? written.replace(/[0-9]/g, (digit) => '০১২৩৪৫৬৭৮৯'[Number(digit)]) : written];
}

/** Writes the lines from corner to corner. They are see-through, so that the card can still be read under them. */
export function drawStamp(canvas: HTMLCanvasElement, lines: string[], family: string) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    const { width, height } = canvas;
    const room = Math.hypot(width, height) * 0.75;
    const size = Math.min(width, height) * 0.11;
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate(-Math.atan2(height, width));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    lines.forEach((line, index) => {
        ctx.font = `700 ${size}px ${family}`;
        // A long purpose is written smaller rather than cut off at the edge.
        const fitted = Math.min(size, size * room / Math.max(1, ctx.measureText(line).width));
        ctx.font = `700 ${fitted}px ${family}`;
        ctx.lineWidth = fitted * 0.07;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
        const y = (index - (lines.length - 1) / 2) * size * 1.4;
        ctx.strokeText(line, 0, y);
        ctx.fillText(line, 0, y);
    });
    ctx.restore();
}
