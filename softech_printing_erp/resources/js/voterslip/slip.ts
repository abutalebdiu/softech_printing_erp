import { LAYOUTS, type PerSheet, type SlipContent } from './model';

export const RENDER_DPI = 300;
const pixels = (millimetres: number) => Math.round(millimetres * RENDER_DPI / 25.4);

/** The size of one slip picture, in pixels, for the chosen number of slips to a sheet. */
export function slipPixels(perSheet: PerSheet): { width: number; height: number } {
    return { width: pixels(LAYOUTS[perSheet].width), height: pixels(LAYOUTS[perSheet].height) };
}

/** How much bigger the writing is on a bigger slip. The text is still shrunk, never cut, when a name or centre is long. */
const TEXT_SCALE: Record<PerSheet, number> = { 8: 1, 6: 1.15, 4: 1.45 };

/**
 * Draws one slip. Eight and six to a sheet put each label beside its value; four to a sheet is tall enough to put
 * the value under the label, which leaves room for larger writing.
 */
export function drawSlip(canvas: HTMLCanvasElement, content: SlipContent, perSheet: PerSheet = 8): void {
    const layout = LAYOUTS[perSheet];
    const size = slipPixels(perSheet);
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    const unit = canvas.width / layout.width;
    const t = TEXT_SCALE[perSheet];
    const stacked = perSheet === 4;
    const family = '"Roboto", "SolaimanLipi", "Nirmala UI", "Vrinda", "Kalpurush", "Segoe UI", system-ui, sans-serif';

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.35 * unit;
    ctx.setLineDash([2 * unit, 1.5 * unit]);
    ctx.strokeRect(0.2 * unit, 0.2 * unit, canvas.width - 0.4 * unit, canvas.height - 0.4 * unit);
    ctx.setLineDash([]);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#000000';

    const fit = (text: string, weight: string, fontSize: number, width: number) => {
        let current = fontSize;
        ctx.font = weight + ' ' + current * unit + 'px ' + family;
        while (ctx.measureText(text).width > width * unit && current > 2.2) {
            current -= 0.2;
            ctx.font = weight + ' ' + current * unit + 'px ' + family;
        }
    };

    const side = 5 * t;
    ctx.textAlign = 'center';
    fit(content.heading, '700', 5.2 * t, layout.width - 2 * side);
    ctx.fillText(content.heading, canvas.width / 2, 8.6 * t * unit);
    if (content.subheading !== '') {
        fit(content.subheading, '400', 3.2 * t, layout.width - 2 * side);
        ctx.fillText(content.subheading, canvas.width / 2, 13.2 * t * unit);
    }
    ctx.beginPath();
    ctx.moveTo(side * unit, 15.4 * t * unit);
    ctx.lineTo((layout.width - side) * unit, 15.4 * t * unit);
    ctx.lineWidth = 0.25 * unit;
    ctx.stroke();

    ctx.textAlign = 'left';
    const top = 21 * t;
    const bottom = 9 * t;
    const count = Math.max(content.rows.length, 1);
    const step = Math.min((stacked ? 15 : 6.6) * (stacked ? 1 : t), (layout.height - top - bottom) / count);
    content.rows.forEach((row, index) => {
        const y = (top + index * step) * unit;
        if (stacked) {
            fit(row.label, '400', 3 * t, layout.width - 2 * side);
            ctx.fillText(row.label, side * unit, y);
            fit(row.value, '700', 3.9 * t, layout.width - 2 * side);
            ctx.fillText(row.value, side * unit, y + step * 0.5 * unit);

            return;
        }
        fit(row.label, '400', 3 * t, 28 * t);
        ctx.fillText(row.label, side * unit, y);
        fit(row.value, '700', 3.7 * t, layout.width - 41 * t);
        ctx.fillText(row.value, 35 * t * unit, y);
    });

    ctx.textAlign = 'center';
    fit(content.note, '400', 2.6 * t, layout.width - 2 * side);
    ctx.fillText(content.note, canvas.width / 2, (layout.height - 3.2 * t) * unit);
}
