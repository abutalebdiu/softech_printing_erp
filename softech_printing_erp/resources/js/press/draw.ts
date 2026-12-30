/*
 * A page described as shapes in millimetres from its top left, and the two ways of drawing it: on a canvas (previews,
 * cards) and into a PDF (press work, where lines stay sharp). Text is always drawn by the browser with the page's own
 * font, so Bangla letters are joined correctly.
 */
import type { PDFDocument, PDFImage, PDFPage } from 'pdf-lib';
import { canvasBlob } from '../photo/canvas';
import { millimetrePoints } from './layout';

export type Picture = CanvasImageSource & { width: number; height: number };
type Dash = [number, number];

export type TextShape = {
    kind: 'text';
    /** The left end, the middle or the right end of the line, as `align` says. */
    x: number;
    /** The middle of the first line. */
    y: number;
    text: string;
    size: number;
    color: string;
    bold?: boolean;
    align?: 'left' | 'center' | 'right';
    /** Text wider than this is made smaller, or wrapped when more than one line is allowed. */
    max?: number;
    lines?: number;
};

export type Shape =
    | { kind: 'rect'; x: number; y: number; width: number; height: number; fill?: string; stroke?: string; line?: number; radius?: number; dash?: Dash }
    | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; stroke: string; line: number; dash?: Dash }
    | TextShape
    /** A filled outline through the points, closed by itself. */
    | { kind: 'polygon'; points: [number, number][]; fill: string }
    /** `radius` rounds the picture's corners; it is followed on a canvas, not in a PDF. */
    | { kind: 'image'; x: number; y: number; width: number; height: number; picture: Picture; fit: 'cover' | 'contain'; radius?: number };

const lineSpacing = 1.5;

function family(): string {
    return getComputedStyle(document.body).fontFamily || 'sans-serif';
}

const fontOf = (pixels: number, bold: boolean | undefined) => `${bold ? 700 : 400} ${pixels}px ${family()}`;

/** How wide a line of text is, in the unit its size is given in. */
export function textWidth(text: string, size: number, bold?: boolean): number {
    const context = document.createElement('canvas').getContext('2d');
    if (!context) throw new Error('canvas');
    context.font = fontOf(100, bold);

    return context.measureText(text).width * size / 100;
}

/** A web font not yet downloaded would leave the first drawing in another face. */
export async function loadFonts(shapes: Shape[]): Promise<void> {
    const words = shapes.filter((shape): shape is TextShape => shape.kind === 'text').map((shape) => shape.text).join('');
    if (!words) return;
    await Promise.all([document.fonts.load(fontOf(32, false), words), document.fonts.load(fontOf(32, true), words)]).catch(() => undefined);
}

/** Words in lines no wider than `width`; what does not fit in `limit` lines stays on the last one. */
function wrap(context: CanvasRenderingContext2D, text: string, width: number, limit: number): string[] {
    const lines: string[] = [];
    for (const paragraph of text.split('\n')) {
        let line = '';
        for (const word of paragraph.split(/\s+/).filter(Boolean)) {
            const longer = line ? line + ' ' + word : word;
            if (line && context.measureText(longer).width > width) {
                lines.push(line);
                line = word;
            } else {
                line = longer;
            }
        }
        lines.push(line);
    }

    return lines.length > limit ? [...lines.slice(0, limit - 1), lines.slice(limit - 1).join(' ')] : lines;
}

function drawText(context: CanvasRenderingContext2D, shape: TextShape, scale: number) {
    if (!shape.text) return;
    let pixels = shape.size * scale;
    context.font = fontOf(pixels, shape.bold);
    const width = shape.max === undefined ? undefined : shape.max * scale;
    const limit = shape.lines ?? 1;
    const wrapped = width !== undefined && limit > 1;
    if (width !== undefined && !wrapped) {
        const needed = context.measureText(shape.text).width;
        if (needed > width) {
            pixels *= Math.max(0.55, width / needed);
            context.font = fontOf(pixels, shape.bold);
        }
    }
    context.fillStyle = shape.color;
    context.textBaseline = 'middle';
    context.textAlign = shape.align ?? 'left';
    const lines = wrapped ? wrap(context, shape.text, width!, limit) : [shape.text];
    lines.forEach((line, index) => context.fillText(line, shape.x * scale, shape.y * scale + index * pixels * lineSpacing, width));
}

function drawPicture(context: CanvasRenderingContext2D, shape: Shape & { kind: 'image' }, scale: number) {
    const { picture, fit } = shape;
    if (!picture.width || !picture.height) return;
    const box = { x: shape.x * scale, y: shape.y * scale, width: shape.width * scale, height: shape.height * scale };
    const ratios = [box.width / picture.width, box.height / picture.height];
    const size = fit === 'cover' ? Math.max(...ratios) : Math.min(...ratios);
    const width = picture.width * size;
    const height = picture.height * size;
    context.save();
    context.beginPath();
    context.roundRect(box.x, box.y, box.width, box.height, (shape.radius ?? 0) * scale);
    context.clip();
    context.drawImage(picture, box.x + (box.width - width) / 2, box.y + (box.height - height) / 2, width, height);
    context.restore();
}

/** Draws the shapes at `scale` canvas pixels to the millimetre. */
export function paint(context: CanvasRenderingContext2D, shapes: Shape[], scale: number) {
    context.imageSmoothingQuality = 'high';
    for (const shape of shapes) {
        if (shape.kind === 'text') {
            drawText(context, shape, scale);
        } else if (shape.kind === 'image') {
            drawPicture(context, shape, scale);
        } else if (shape.kind === 'polygon') {
            context.beginPath();
            shape.points.forEach(([x, y], index) => context[index ? 'lineTo' : 'moveTo'](x * scale, y * scale));
            context.closePath();
            context.fillStyle = shape.fill;
            context.fill();
        } else if (shape.kind === 'line') {
            context.setLineDash((shape.dash ?? []).map((length) => length * scale));
            context.strokeStyle = shape.stroke;
            context.lineWidth = Math.max(0.5, shape.line * scale);
            context.beginPath();
            context.moveTo(shape.x1 * scale, shape.y1 * scale);
            context.lineTo(shape.x2 * scale, shape.y2 * scale);
            context.stroke();
        } else {
            context.setLineDash((shape.dash ?? []).map((length) => length * scale));
            context.beginPath();
            context.roundRect(shape.x * scale, shape.y * scale, shape.width * scale, shape.height * scale, (shape.radius ?? 0) * scale);
            if (shape.fill) {
                context.fillStyle = shape.fill;
                context.fill();
            }
            if (shape.stroke) {
                context.strokeStyle = shape.stroke;
                context.lineWidth = Math.max(0.5, (shape.line ?? 0.2) * scale);
                context.stroke();
            }
        }
    }
    context.setLineDash([]);
}

/** A white canvas of the given size in millimetres with the shapes drawn on it. */
export async function drawCanvas(size: { width: number; height: number }, shapes: Shape[], dpi: number): Promise<HTMLCanvasElement> {
    await loadFonts(shapes);
    const scale = dpi / 25.4;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(size.width * scale));
    canvas.height = Math.max(1, Math.round(size.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    paint(context, shapes, scale);

    return canvas;
}

const textDpi = 600;
type TextPicture = { image: PDFImage; width: number; height: number; pad: number };

/**
 * Draws shapes into PDF pages of one document. A line of text becomes one sharp picture, reused wherever the same words
 * are written the same way.
 */
export function pdfPainter(document_: PDFDocument, lib: typeof import('pdf-lib')) {
    const texts = new Map<string, Promise<TextPicture>>();
    const pictures = new Map<Picture, Promise<PDFImage>>();
    const colour = (hex: string) => {
        const value = parseInt(hex.slice(1), 16);

        return lib.rgb((value >> 16 & 255) / 255, (value >> 8 & 255) / 255, (value & 255) / 255);
    };

    async function writing(shape: TextShape): Promise<TextPicture> {
        const pixels = shape.size * textDpi / 25.4;
        const font = fontOf(pixels, shape.bold);
        await document.fonts.load(font, shape.text).catch(() => []);
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        if (!context) throw new Error('canvas');
        context.font = font;
        const pad = Math.ceil(pixels * 0.25);
        canvas.width = Math.max(1, Math.ceil(context.measureText(shape.text).width) + 2 * pad);
        canvas.height = Math.ceil(pixels * 1.8);
        context.font = font;
        context.fillStyle = shape.color;
        context.textBaseline = 'middle';
        context.fillText(shape.text, pad, canvas.height / 2);
        const png = await canvasBlob(canvas, 'image/png', 1);
        const result = { width: canvas.width * 25.4 / textDpi, height: canvas.height * 25.4 / textDpi, pad: pad * 25.4 / textDpi };
        canvas.width = 0;
        canvas.height = 0;

        return { ...result, image: await document_.embedPng(await png.arrayBuffer()) };
    }

    function textPicture(shape: TextShape): Promise<TextPicture> {
        const key = [shape.text, shape.size, shape.color, shape.bold].join('|');
        let made = texts.get(key);
        if (!made) {
            made = writing(shape);
            texts.set(key, made);
        }

        return made;
    }

    function embedded(picture: Picture): Promise<PDFImage> {
        let made = pictures.get(picture);
        if (!made) {
            made = (async () => {
                const canvas = document.createElement('canvas');
                canvas.width = picture.width;
                canvas.height = picture.height;
                canvas.getContext('2d')?.drawImage(picture, 0, 0);
                const png = await canvasBlob(canvas, 'image/png', 1);
                canvas.width = 0;
                canvas.height = 0;

                return document_.embedPng(await png.arrayBuffer());
            })();
            pictures.set(picture, made);
        }

        return made;
    }

    /** `height` is the page's height in millimetres. */
    return async function paintPage(page: PDFPage, height: number, shapes: Shape[]) {
        const point = (mm: number) => mm * millimetrePoints;
        const up = (mm: number) => point(height - mm);
        for (const shape of shapes) {
            if (shape.kind === 'text') {
                if (!shape.text) continue;
                const made = await textPicture(shape);
                const room = shape.max === undefined ? Infinity : shape.max + 2 * made.pad;
                const size = Math.min(1, room / made.width);
                const width = made.width * size;
                const tall = made.height * size;
                const left = shape.align === 'center' ? shape.x - width / 2 : shape.align === 'right' ? shape.x - width + made.pad * size : shape.x - made.pad * size;
                page.drawImage(made.image, { x: point(left), y: up(shape.y + tall / 2), width: point(width), height: point(tall) });
            } else if (shape.kind === 'image') {
                const image = await embedded(shape.picture);
                const size = Math.min(shape.width / shape.picture.width, shape.height / shape.picture.height);
                const width = shape.picture.width * size;
                const tall = shape.picture.height * size;
                page.drawImage(image, {
                    x: point(shape.x + (shape.width - width) / 2), y: up(shape.y + (shape.height + tall) / 2), width: point(width), height: point(tall),
                });
            } else if (shape.kind === 'polygon') {
                const path = shape.points.map(([x, y], index) => `${index ? 'L' : 'M'} ${point(x)} ${point(y)}`).join(' ') + ' Z';
                page.drawSvgPath(path, { x: 0, y: point(height), color: colour(shape.fill), borderWidth: 0 });
            } else if (shape.kind === 'line') {
                page.drawLine({
                    start: { x: point(shape.x1), y: up(shape.y1) }, end: { x: point(shape.x2), y: up(shape.y2) },
                    thickness: point(shape.line), color: colour(shape.stroke), dashArray: shape.dash?.map(point),
                });
            } else {
                const radius = Math.min(shape.radius ?? 0, shape.width / 2, shape.height / 2);
                const style = {
                    color: shape.fill ? colour(shape.fill) : undefined,
                    borderColor: shape.stroke ? colour(shape.stroke) : undefined,
                    borderWidth: shape.stroke ? point(shape.line ?? 0.2) : 0,
                    borderDashArray: shape.dash?.map(point),
                };
                if (radius > 0) {
                    const [w, h, r] = [point(shape.width), point(shape.height), point(radius)];
                    const path = `M ${r} 0 H ${w - r} A ${r} ${r} 0 0 1 ${w} ${r} V ${h - r} A ${r} ${r} 0 0 1 ${w - r} ${h} H ${r} A ${r} ${r} 0 0 1 0 ${h - r} V ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`;
                    page.drawSvgPath(path, { x: point(shape.x), y: up(shape.y), ...style });
                } else {
                    page.drawRectangle({ x: point(shape.x), y: up(shape.y + shape.height), width: point(shape.width), height: point(shape.height), ...style });
                }
            }
        }
    };
}
