import { SHEET, SLIP, type SlipContent } from './model';

export const RENDER_DPI = 300;
const pixels = (millimetres: number) => Math.round(millimetres * RENDER_DPI / 25.4);
export const SLIP_PIXELS = { width: pixels(SLIP.width), height: pixels(SLIP.height) };

/** Draws one slip. The text is shrunk, never cut, when a name or centre is long. */
export function drawSlip(canvas: HTMLCanvasElement, content: SlipContent): void {
    canvas.width = SLIP_PIXELS.width;
    canvas.height = SLIP_PIXELS.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    const unit = canvas.width / SLIP.width;
    const family = '"Noto Sans Bengali", "Nirmala UI", "Vrinda", "Kalpurush", "Segoe UI", system-ui, sans-serif';

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.35 * unit;
    ctx.setLineDash([2 * unit, 1.5 * unit]);
    ctx.strokeRect(0.2 * unit, 0.2 * unit, canvas.width - 0.4 * unit, canvas.height - 0.4 * unit);
    ctx.setLineDash([]);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#000000';

    const fit = (text: string, weight: string, size: number, width: number) => {
        let current = size;
        ctx.font = weight + ' ' + current * unit + 'px ' + family;
        while (ctx.measureText(text).width > width * unit && current > 2.2) {
            current -= 0.2;
            ctx.font = weight + ' ' + current * unit + 'px ' + family;
        }
    };

    ctx.textAlign = 'center';
    fit(content.heading, '700', 5.2, SLIP.width - 10);
    ctx.fillText(content.heading, canvas.width / 2, 8.6 * unit);
    if (content.subheading !== '') {
        fit(content.subheading, '400', 3.2, SLIP.width - 10);
        ctx.fillText(content.subheading, canvas.width / 2, 13.2 * unit);
    }
    ctx.beginPath();
    ctx.moveTo(5 * unit, 15.4 * unit);
    ctx.lineTo((SLIP.width - 5) * unit, 15.4 * unit);
    ctx.lineWidth = 0.25 * unit;
    ctx.stroke();

    ctx.textAlign = 'left';
    const top = 21;
    const step = Math.min(6.6, (SLIP.height - top - 9) / Math.max(content.rows.length, 1));
    content.rows.forEach((row, index) => {
        const y = (top + index * step) * unit;
        fit(row.label, '400', 3, 28);
        ctx.fillText(row.label, 5 * unit, y);
        fit(row.value, '700', 3.7, SLIP.width - 41);
        ctx.fillText(row.value, 35 * unit, y);
    });

    ctx.textAlign = 'center';
    fit(content.note, '400', 2.6, SLIP.width - 10);
    ctx.fillText(content.note, canvas.width / 2, (SLIP.height - 3.2) * unit);
}
