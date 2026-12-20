import { canvasBlob } from '../photo/canvas';
import type { CodeFormat } from './input';
import { code128Modules, ean13Modules } from './linear';
import { qrModules } from './qr';

function whiteBackground(canvas: HTMLCanvasElement, width: number, height: number) {
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    context.fillStyle = '#000';
    return context;
}

function drawQr(canvas: HTMLCanvasElement, text: string) {
    const grid = qrModules(text);
    const scale = 8;
    const quiet = 4;
    const size = (grid.length + 2 * quiet) * scale;
    const context = whiteBackground(canvas, size, size);
    grid.forEach((row, y) => row.forEach((value, x) => {
        if (value) context.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
    }));
}

function drawBarcode(canvas: HTMLCanvasElement, format: 'code128' | 'ean13', text: string) {
    const ean = format === 'ean13';
    const bars = ean ? ean13Modules(text) : code128Modules(text);
    const unit = 4;
    const quiet = 12;
    const top = 16;
    const height = ean ? 232 : 168;
    const width = (bars.length + 2 * quiet) * unit;
    const context = whiteBackground(canvas, width, top + height + 44);
    const guard = (index: number) => index < 3 || (index >= 45 && index < 50) || index >= 92;
    for (let index = 0; index < bars.length; index++) {
        if (bars[index] === '1') {
            context.fillRect((quiet + index) * unit, top, unit, height + (ean && guard(index) ? 5 * unit : 0));
        }
    }
    context.font = '24px monospace';
    context.textAlign = 'center';
    if (ean) {
        const drawDigit = (digit: string, center: number) => context.fillText(digit, (quiet + center) * unit, top + height + 24);
        drawDigit(text[0], -5);
        for (let index = 0; index < 6; index++) {
            drawDigit(text[index + 1], 6.5 + index * 7);
            drawDigit(text[index + 7], 53.5 + index * 7);
        }
    } else {
        context.fillText(text, width / 2, top + height + 30);
    }
}

export async function renderCode(format: CodeFormat, text: string) {
    const canvas = document.createElement('canvas');
    if (format === 'qr') drawQr(canvas, text);
    else drawBarcode(canvas, format, text);
    return canvasBlob(canvas, 'image/png', 1);
}
