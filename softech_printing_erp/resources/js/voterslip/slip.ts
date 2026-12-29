import { LAYOUTS, wrapText, type PerSheet, type SlipContent } from './model';

export const RENDER_DPI = 300;
const pixels = (millimetres: number) => Math.round(millimetres * RENDER_DPI / 25.4);

/** The size of one slip picture, in pixels, for the chosen number of slips to a sheet. */
export function slipPixels(perSheet: PerSheet): { width: number; height: number } {
    return { width: pixels(LAYOUTS[perSheet].width), height: pixels(LAYOUTS[perSheet].height) };
}

/** How much bigger the writing is on a bigger slip. The text is still shrunk or wrapped, never cut, when it is long. */
const TEXT_SCALE: Record<4 | 6 | 8, number> = { 8: 1, 6: 1.15, 4: 1.45 };
/** The smallest writing, in millimetres: about 6 point. */
const SMALLEST = 2.2;

export const SLIP_FONT = '"Roboto", "SolaimanLipi", "Nirmala UI", "Vrinda", "Kalpurush", "Segoe UI", system-ui, sans-serif';

export type Placed = { size: number; lines: string[] };

/**
 * The biggest writing, from `fontSize` millimetres down, at which the text goes into `max` millimetres on at most
 * `most` lines. `unit` is how many pixels the canvas gives one millimetre.
 */
export function fitText(ctx: CanvasRenderingContext2D, unit: number, text: string, weight: string, fontSize: number, max: number, most = 1): Placed {
    const font = (size: number) => {
        ctx.font = weight + ' ' + size * unit + 'px ' + SLIP_FONT;
    };
    const fits = (line: string) => ctx.measureText(line).width <= max * unit;
    for (let current = fontSize; current > SMALLEST; current -= 0.2) {
        font(current);
        const lines = wrapText(text, fits, current > fontSize * 0.85 ? 1 : most);
        if (lines) return { size: current, lines };
    }
    font(SMALLEST);

    return { size: SMALLEST, lines: wrapText(text, fits, most) ?? [text] };
}

/** A canvas draws with whatever fonts have arrived and does not wait, so they are asked for before drawing. */
export function loadSlipFonts(): Promise<unknown> {
    return Promise.allSettled(['Roboto', 'SolaimanLipi'].flatMap((family) => [400, 700].map((weight) => document.fonts.load(`${weight} 16px ${family}`))));
}

/** Ten and fourteen to a sheet are short slips: one line for each thing, under a one-line heading. */
function drawShort(ctx: CanvasRenderingContext2D, unit: number, content: SlipContent, width: number, height: number): void {
    const side = 3.5;
    const inner = width - 2 * side;
    const write = (line: string, weight: string, size: number, x: number, y: number, max: number) => {
        ctx.font = weight + ' ' + size * unit + 'px ' + SLIP_FONT;
        ctx.fillText(line, x * unit, y * unit, max * unit);
    };
    const centred = (text: string, weight: string, size: number, y: number) => {
        const placed = fitText(ctx, unit, text, weight, size, inner);
        write(placed.lines[0], weight, placed.size, width / 2, y, inner);
    };

    ctx.textAlign = 'center';
    centred([content.heading, content.subheading].filter((part) => part !== '').join(' · '), '700', 3.6, 5);
    ctx.lineWidth = 0.25 * unit;
    ctx.beginPath();
    ctx.moveTo(side * unit, 6.6 * unit);
    ctx.lineTo((width - side) * unit, 6.6 * unit);
    ctx.stroke();

    // The bottom is drawn upwards: the printer's line on as many lines as it needs, then the note above it.
    let y = height - 1.8;
    if (content.printer.length > 0) {
        const placed = fitText(ctx, unit, content.printer.join(' · '), '400', SMALLEST, inner, 3);
        for (const line of [...placed.lines].reverse()) {
            write(line, '400', placed.size, width / 2, y, inner);
            y -= 2.6;
        }
    }
    centred(content.note, '400', SMALLEST, y);

    ctx.textAlign = 'left';
    const top = 10.4;
    const bottom = y - 3.2;
    const pitch = Math.min(4.8, (bottom - top) / Math.max(content.rows.length - 1, 1));
    const size = Math.min(3.4, pitch * 0.9);
    content.rows.forEach((row, index) => {
        const label = row.label + ': ';
        const at = top + index * pitch;
        ctx.font = '400 ' + size * unit + 'px ' + SLIP_FONT;
        const indent = ctx.measureText(label).width / unit;
        write(label, '400', size, side, at, indent);
        const value = fitText(ctx, unit, row.value, '700', size, inner - indent);
        write(value.lines[0], '700', value.size, side + indent, at, inner - indent);
    });
}

/**
 * Draws one slip. Eight and six to a sheet put each label beside its value; four to a sheet is tall enough to put
 * the value under the label, which leaves room for larger writing, unless there is too much to print for that. A long
 * name or centre goes onto a second line before the writing gets much smaller. The printer's line, when there is one,
 * sits at the very bottom. Ten and fourteen to a sheet are drawn by {@link drawShort}.
 */
export function drawSlip(canvas: HTMLCanvasElement, content: SlipContent, perSheet: PerSheet = 8): void {
    const { width, height } = LAYOUTS[perSheet];
    const size = slipPixels(perSheet);
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    const unit = canvas.width / width;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.35 * unit;
    ctx.setLineDash([2 * unit, 1.5 * unit]);
    ctx.strokeRect(0.2 * unit, 0.2 * unit, canvas.width - 0.4 * unit, canvas.height - 0.4 * unit);
    ctx.setLineDash([]);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#000000';
    if (perSheet === 10 || perSheet === 14) return drawShort(ctx, unit, content, width, height);

    const crowded = perSheet === 4 && content.rows.length > 6;
    const t = crowded ? 1.1 : TEXT_SCALE[perSheet];
    const stacked = perSheet === 4 && !crowded;
    const font = (weight: string, fontSize: number) => {
        ctx.font = weight + ' ' + fontSize * unit + 'px ' + SLIP_FONT;
    };
    const place = (text: string, weight: string, fontSize: number, max: number, most = 1): Placed => fitText(ctx, unit, text, weight, fontSize, max, most);
    /** Positions are in millimetres. The width given to the canvas squeezes a line that still does not fit. */
    const write = (line: string, weight: string, fontSize: number, x: number, y: number, max: number) => {
        font(weight, fontSize);
        ctx.fillText(line, x * unit, y * unit, max * unit);
    };

    const side = 5 * t;
    const inner = width - 2 * side;
    const centred = (text: string, weight: string, fontSize: number, y: number) => {
        const placed = place(text, weight, fontSize, inner);
        write(placed.lines[0], weight, placed.size, width / 2, y, inner);
    };

    ctx.textAlign = 'center';
    centred(content.heading, '700', 5.2 * t, 7.6 * t);
    if (content.subheading !== '') centred(content.subheading, '400', 3.2 * t, 12.2 * t);
    ctx.beginPath();
    ctx.moveTo(side * unit, 14.2 * t * unit);
    ctx.lineTo((width - side) * unit, 14.2 * t * unit);
    ctx.lineWidth = 0.25 * unit;
    ctx.stroke();

    // The bottom is drawn upwards: the printer's line, then the note above it.
    const placedPrinter = content.printer.map((text) => place(text, '400', 2.4 * t, inner, 2));
    const printer = placedPrinter.flatMap((placed) => placed.lines);
    // All of it in one size; a smaller size than a line was broken for still fits.
    const printerSize = Math.min(2.4 * t, ...placedPrinter.map((placed) => placed.size));
    let y = height - 2.2 * t;
    for (const line of [...printer].reverse()) {
        write(line, '400', printerSize, width / 2, y, inner);
        y -= 2.9 * t;
    }
    const noteAt = printer.length === 0 ? height - 2.8 * t : y - 0.6 * t;
    centred(content.note, '400', 2.6 * t, noteAt);

    ctx.textAlign = 'left';
    const top = 19.4 * t;
    const bottom = noteAt - 4.4 * t;
    const valueAt = stacked ? side : side + 24 * t;
    const valueWidth = stacked ? inner : width - valueAt - side + t;
    const rows = content.rows.map((row) => ({ label: row.label, value: place(row.value, '700', (stacked ? 3.9 : 3.7) * t, valueWidth, 2) }));
    const lines = rows.reduce((total, row) => total + row.value.lines.length, 0);

    // Lines are moved closer, and the writing made smaller with them, only when the slip would otherwise run out of room.
    const beside = Math.min(6.6 * t, (bottom - top) / Math.max(lines - 1, 1));
    const under = { value: 4.55 * t, label: 4.7 * t, more: 4 * t };
    const needed = rows.length * under.value + Math.max(rows.length - 1, 0) * under.label + (lines - rows.length) * under.more;
    const squeeze = Math.min(1, stacked ? (bottom - top) / needed : beside / (4.2 * t));

    let at = top;
    for (const row of rows) {
        const label = place(row.label, '400', 3 * t, stacked ? inner : 22 * t);
        const labelSize = label.size * squeeze;
        const valueSize = row.value.size * squeeze;
        write(label.lines[0], '400', labelSize, side, at, stacked ? inner : 22 * t);
        if (stacked) at += under.value * squeeze;
        row.value.lines.forEach((line, index) => {
            // The second line of one value sits closer than the next row does.
            if (index > 0) at += stacked ? under.more * squeeze : Math.min(beside, 4.4 * t);
            write(line, '700', valueSize, valueAt, at, valueWidth);
        });
        at += stacked ? under.label * squeeze : beside;
    }
}
