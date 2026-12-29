import { decodeLocalImage } from '../photo/localImage';
import { callLine, candidateContent, PICTURES, toGrey, type Box, type Candidate, type CandidateContent, type Design, type PictureKind, type Row } from './candidate';
import { cleanText, printerLines, showDate, slipWords, toBanglaDigits, type Printer, type SlipLang, type Voter } from './model';
import { fitText, SLIP_FONT } from './slip';

export type Pictures = Partial<Record<PictureKind, HTMLImageElement>>;

/** Loads the candidate's pictures. One that cannot be read is left out rather than stopping the slips. */
export async function loadPictures(candidate: Candidate): Promise<Pictures> {
    const pictures: Pictures = {};
    await Promise.all(PICTURES.map(async (kind) => {
        if (candidate[kind] === '') return;
        const image = new Image();
        image.src = candidate[kind];
        try {
            await image.decode();
            pictures[kind] = image;
        } catch {
            // Left out.
        }
    }));

    return pictures;
}

/**
 * An uploaded picture made ready for a slip: turned upright, no bigger than a slip can show, black and white on white.
 * It is kept as a data URL so it can be remembered on this computer. A symbol stays a PNG so its lines stay sharp.
 */
export async function prepareUpload(file: File, kind: PictureKind): Promise<string> {
    const bitmap = await decodeLocalImage(file);
    const most = kind === 'poster' ? 1400 : 900;
    const scale = Math.min(1, most / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('canvas');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    toGrey(pixels.data);
    ctx.putImageData(pixels, 0, 0);
    const url = kind === 'symbol' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.88);
    canvas.width = canvas.height = 0;

    return url;
}

/** A voter's words for a candidate slip, in the slip's language and digits. */
export function slipLines(voter: Voter, lang: SlipLang, date: string): CandidateContent {
    const words = slipWords[lang];
    const digits = (text: string) => (lang === 'bn' ? toBanglaDigits(text) : text);

    return candidateContent(voter, words, digits, showDate(voter.birthDate ?? '', lang), showDate(date, lang));
}

/** Drawing in millimetres on one canvas. */
function pen(canvas: HTMLCanvasElement, width: number, height: number, dpi: number) {
    canvas.width = Math.round(width * dpi / 25.4);
    canvas.height = Math.round(height * dpi / 25.4);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('canvas');
    const unit = canvas.width / width;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#000000';
    ctx.textBaseline = 'alphabetic';

    const font = (weight: string, size: number) => {
        ctx.font = weight + ' ' + size * unit + 'px ' + SLIP_FONT;
    };
    const fit = (text: string, weight: string, size: number, max: number, most = 1) => fitText(ctx, unit, text, weight, size, max, most);
    /** One line, or `most` lines when it is too long, centred on `x`, with the first baseline at `y`. */
    const centred = (text: string, weight: string, size: number, x: number, y: number, max: number, most = 1, white = false) => {
        if (text === '') return;
        const placed = fit(text, weight, size, max, most);
        font(weight, placed.size);
        ctx.textAlign = 'center';
        ctx.fillStyle = white ? '#ffffff' : '#000000';
        placed.lines.forEach((line, index) => ctx.fillText(line, x * unit, (y + index * placed.size * 1.25) * unit, max * unit));
        ctx.fillStyle = '#000000';
    };
    const left = (text: string, weight: string, size: number, x: number, y: number, max?: number) => {
        font(weight, size);
        ctx.textAlign = 'left';
        ctx.fillText(text, x * unit, y * unit, max === undefined ? undefined : max * unit);
    };
    const measure = (text: string, weight: string, size: number) => {
        font(weight, size);

        return ctx.measureText(text).width / unit;
    };
    const line = (x1: number, y1: number, x2: number, y2: number, thick = 0.3) => {
        ctx.lineWidth = thick * unit;
        ctx.beginPath();
        ctx.moveTo(x1 * unit, y1 * unit);
        ctx.lineTo(x2 * unit, y2 * unit);
        ctx.stroke();
    };
    const frame = (box: Box, thick = 0.35) => {
        ctx.lineWidth = thick * unit;
        ctx.strokeRect(box.x * unit, box.y * unit, box.width * unit, box.height * unit);
    };
    const black = (box: Box) => ctx.fillRect(box.x * unit, box.y * unit, box.width * unit, box.height * unit);
    /** Puts a picture in a box: `cover` fills it and trims the sides, keeping the top where a face is; else all of it shows. */
    const picture = (image: HTMLImageElement, box: Box, cover = false) => {
        const scale = (cover ? Math.max : Math.min)(box.width / image.naturalWidth, box.height / image.naturalHeight);
        const width = image.naturalWidth * scale;
        const height = image.naturalHeight * scale;
        ctx.save();
        ctx.beginPath();
        ctx.rect(box.x * unit, box.y * unit, box.width * unit, box.height * unit);
        ctx.clip();
        ctx.drawImage(image, (box.x + (box.width - width) / 2) * unit, (box.y + (cover ? Math.min(0, (box.height - height) / 4) : (box.height - height) / 2)) * unit, width * unit, height * unit);
        ctx.restore();
    };
    const cutLine = () => {
        ctx.setLineDash([2 * unit, 1.5 * unit]);
        frame({ x: 0.2, y: 0.2, width: width - 0.4, height: height - 0.4 });
        ctx.setLineDash([]);
    };

    return { ctx, unit, fit, centred, left, measure, line, frame, black, picture, cutLine };
}

type Pen = ReturnType<typeof pen>;

/** The candidate's photo in a framed box, when there is one. */
function portrait(draw: Pen, image: HTMLImageElement | undefined, box: Box) {
    if (!image) return;
    draw.picture(image, box, true);
    draw.frame(box);
}

/** The symbol in its box with its words under it. Without a picture of it, the words stand in the box. */
function mark(draw: Pen, image: HTMLImageElement | undefined, box: Box, label: string, size: number) {
    const x = box.x + box.width / 2;
    if (image) {
        draw.picture(image, box);
        draw.centred(label, '700', size, x, box.y + box.height + size, box.width + 4, 2);
    } else {
        draw.centred(label, '700', size * 1.5, x, box.y + box.height / 2, box.width, 3);
    }
}

/**
 * The candidate's part of a strip slip: the pictures, then the post and the name in a column on the left, and over the
 * voter's side the line that asks for the vote. A short slip has no room for the post in the column, so it goes over
 * the voter's side too. `words` are already cleaned.
 */
function stripPart(draw: Pen, design: Design, pictures: Pictures, words: { heading: string; place: string; name: string; post: string; symbolName: string; call: string }) {
    const { width, height } = design.top;
    const { photo, symbol, poster } = pictures;
    const short = height < 40;
    const middle = width / 2;

    draw.line(width, 0, width, height, 0.5);
    const head = short ? [words.post, words.call].filter((part) => part !== '').join(' · ') : words.call || words.heading || words.place;
    draw.centred(head, '700', 3.3, width + (design.width - width) / 2, 3.9, design.width - width - 2);
    draw.line(width, 5.2, design.width, 5.2, 0.25);
    if (poster) {
        draw.picture(poster, { x: 0.8, y: 0.8, width: width - 1.6, height: height - 1.6 });

        return;
    }

    const band = Math.min(9, Math.max(7, height * 0.18));
    const postRoom = short ? 0 : 4.6;
    const room = height - band - postRoom - 1.6;
    const marked = symbol !== undefined || words.symbolName !== '';
    // How much of the place the photo gets when there is also a symbol.
    const share = design.look === 'banner' ? 0.64 : design.look === 'symbol' ? 0.4 : 0.54;
    const stacked = height >= 60;
    const full = width - 2;
    const photoBox = !marked
        ? { x: 4, y: 1, width: width - 8, height: room }
        : stacked ? { x: 4, y: 1, width: width - 8, height: room * share } : { x: 1, y: 1, width: (full - 1) * share, height: room };
    const symbolBox = !photo
        ? { x: 4, y: 1, width: width - 8, height: room }
        : stacked
            ? { x: 4, y: photoBox.y + photoBox.height + 1, width: width - 8, height: room - photoBox.height - 1 }
            : { x: photoBox.x + photoBox.width + 1, y: 1, width: full - 1 - photoBox.width, height: room };
    portrait(draw, photo, photoBox);
    if (symbol) {
        const named = words.symbolName !== '' && !short;
        draw.picture(symbol, named ? { ...symbolBox, height: symbolBox.height - 3.4 } : symbolBox);
        if (named) draw.centred(words.symbolName, '700', 2.8, symbolBox.x + symbolBox.width / 2, symbolBox.y + symbolBox.height - 0.6, symbolBox.width);
    } else if (words.symbolName !== '') {
        draw.centred(words.symbolName, '700', short ? 3.6 : 5, symbolBox.x + symbolBox.width / 2, symbolBox.y + symbolBox.height / 2 + 1.5, symbolBox.width, 2);
    }
    if (!short) draw.centred(words.post, '700', 2.9, middle, height - band - 1.4, width - 2);
    draw.black({ x: 0, y: height - band, width, height: band });
    draw.centred(words.name, '700', Math.min(4.8, band * 0.55), middle, height - band * 0.32, width - 1.5, 1, true);
}

/** The candidate's part of a slip, the same on every one of them. */
function candidatePart(draw: Pen, design: Design, candidate: Candidate, pictures: Pictures, lang: SlipLang) {
    const id = design.shape;
    const { top } = design;
    const heading = cleanText(candidate.heading);
    const place = cleanText(candidate.place);
    const name = cleanText(candidate.name);
    const post = cleanText(candidate.post);
    const symbolName = cleanText(candidate.symbolName);
    const call = cleanText(callLine(candidate, lang));
    const { photo, symbol, poster } = pictures;

    if (id === 'strip') {
        stripPart(draw, design, pictures, { heading, place, name, post, symbolName, call });
        draw.line(0, top.height, design.width, top.height, 0.5);

        return;
    }
    if (poster) {
        draw.picture(poster, { x: 1, y: 1, width: top.width - 2, height: top.height - 2 });

        return;
    }
    if (id === 'tall') {
        draw.centred(heading, '400', 3.4, 38, 4.6, 70);
        draw.centred(place, '700', 4.8, 38, 10.2, 72);
        portrait(draw, photo, { x: symbol || symbolName ? 6 : 22.5, y: 12.5, width: 31, height: 33 });
        mark(draw, symbol, photo ? { x: 46, y: 12.5, width: 24, height: 28 } : { x: 23, y: 12.5, width: 30, height: 29 }, symbolName, 4.4);
        draw.centred(post, '700', 4, 38, 50.4, 72);
        draw.black({ x: 0, y: 52, width: 76, height: 9 });
        draw.centred(name, '700', 6.2, 38, 58.6, 72, 1, true);
        draw.centred(call, '700', 3.6, 38, 64.6, 72);
    } else if (id === 'banner') {
        draw.black({ x: 0, y: 0, width: 76, height: 13.8 });
        draw.centred(post, '700', 3.6, 38, 4.8, 72, 1, true);
        draw.centred(name, '700', 6.6, 38, 11.6, 72, 1, true);
        portrait(draw, photo, { x: symbol || symbolName ? 3 : 16.5, y: 15.6, width: 43, height: 41 });
        mark(draw, symbol, photo ? { x: 50, y: 17, width: 23, height: 27 } : { x: 22, y: 16, width: 32, height: 34 }, symbolName, 4.4);
        if (photo) draw.centred(call, '700', 3.1, 61.5, 52.5, 24, 2);
        draw.centred(photo ? heading : call || heading, '400', 3, 38, 60.4, 72);
        draw.centred(place, '700', 3.8, 38, 64.8, 72);
    } else if (id === 'symbol') {
        draw.centred(heading, '400', 3.4, 38, 4.6, 70);
        draw.centred(place, '700', 4.8, 38, 10.2, 72);
        portrait(draw, photo, { x: 3, y: 13, width: 23, height: 27 });
        draw.centred(post, '700', 3.2, photo ? 14.5 : 38, photo ? 45 : 55.6, photo ? 25 : 72, 2);
        mark(draw, symbol, photo ? { x: 30, y: 12, width: 43, height: 38 } : { x: 17, y: 11.5, width: 42, height: 36 }, '', 4);
        draw.centred(symbol ? call || symbolName : symbolName, '700', 4.2, photo ? 52 : 38, photo ? 54.4 : 51, photo ? 45 : 72);
        draw.black({ x: 0, y: 57, width: 76, height: 9 });
        draw.centred(name, '700', 6.2, 38, 63.6, 72, 1, true);
    } else if (id === 'wide') {
        portrait(draw, photo, { x: 7.5, y: 2.5, width: 25, height: 26 });
        const nameAt = photo ? 30 : 6;
        draw.black({ x: 0, y: nameAt, width: 40, height: 7.8 });
        draw.centred(name, '700', 4.6, 20, nameAt + 5.6, 37, 1, true);
        draw.centred(post, '700', 3.3, 20, nameAt + 11.6, 38);
        mark(draw, symbol, { x: 8, y: photo ? 43.5 : 26, width: 24, height: photo ? 20 : 34 }, symbolName, 4.2);
        draw.line(40, 0, 40, 70, 0.5);
        // The heading of the voter's side is the same on every slip too.
        const title = slipWords[lang].heading;
        draw.left(title, '700', 5, 42.5, 6.4);
        const room = 75 - draw.measure(title, '700', 5) - 4;
        const beside = draw.fit(place || heading, '400', 3.2, room);
        draw.left(beside.lines[0], '400', beside.size, 117.5 - Math.min(room, draw.measure(beside.lines[0], '400', beside.size)), 6.4, room);
        draw.line(42.5, 8.2, 117.5, 8.2);
    } else {
        portrait(draw, photo, { x: 2, y: 1.5, width: 17, height: 19 });
        if (symbol) draw.picture(symbol, { x: 75, y: 1.5, width: 15, height: 19 });
        const room = 92 - 2 * Math.max(photo ? 21 : 3, symbol ? 19 : 3);
        draw.centred([post, symbol ? '' : symbolName].filter((part) => part !== '').join(' · '), '700', 3.3, 46, 4.6, room);
        draw.centred(name, '700', 5.6, 46, 11, room);
        draw.centred(call, '400', 3.3, 46, 15.8, room);
        draw.centred(place || heading, '400', 2.9, 46, 20.2, room);
    }
    if (id !== 'wide') draw.line(0, top.height, top.width, top.height, 0.5);
}

/** Everything on a slip that does not change from voter to voter: the candidate's part, the frame and the printer's line. */
export function drawStatic(canvas: HTMLCanvasElement, design: Design, candidate: Candidate, pictures: Pictures, lang: SlipLang, printer: Printer | null, dpi = 300): void {
    const draw = pen(canvas, design.width, design.height, dpi);
    candidatePart(draw, design, candidate, pictures, lang);

    // The printer's line: who and how many on one line where it fits, else one under the other, clear of the cut line.
    const { footer } = design;
    const parts = printerLines(printer, lang);
    if (parts.length > 0) {
        draw.line(0, footer.y, design.width, footer.y, 0.2);
        const room = design.width - 3;
        const joined = parts.join(' · ');
        const lines = draw.measure(joined, '400', 2.3) <= room ? [joined] : parts;
        lines.forEach((line, index) => draw.centred(line, '400', 2.3, design.width / 2, footer.y + (lines.length > 1 ? 2.5 + index * 2.45 : 3.7), room));
    }
    draw.cutLine();
}

type Block = { kind: 'row'; row: Row; big: boolean } | { kind: 'numbers' };

/** One voter's lines, on a canvas the size of the design's data box. Writing is made smaller only when it would not fit. */
export function drawData(canvas: HTMLCanvasElement, design: Design, content: CandidateContent, dpi = 300): void {
    const { width, height } = design.data;
    const draw = pen(canvas, width, height, dpi);
    const pad = 1.8;
    const inner = width - 2 * pad;
    const row = (value: Row, big = false): Block[] => (value.value === '' ? [] : [{ kind: 'row', row: value, big }]);
    const where = [...row(content.centre), ...row(content.area)];
    const whom = [...row(content.name, true), ...row(content.father), ...row(content.mother), ...row(content.birth), ...row(content.address)];
    const blocks: Block[] = design.placeFirst
        ? [...where, { kind: 'numbers' }, ...whom, ...row(content.date)]
        : [{ kind: 'numbers' }, ...whom, ...where.slice().reverse(), ...row(content.date)];

    /** Lays every block out at `scale` and says how tall each is. */
    const plan = (scale: number) => blocks.map((block) => {
        if (block.kind === 'numbers') {
            return { block, size: design.text.number * scale, lines: [] as string[], indent: 0, height: (design.stackedNumbers ? design.text.number * 1.15 + design.text.label * 1.25 + 0.8 : design.text.number * 1.35) * scale };
        }
        const size = (block.big ? design.text.name : design.text.row) * scale;
        const labelSize = design.text.row * scale * 0.95;
        const indent = draw.measure(block.row.label + ': ', '400', labelSize);
        const placed = draw.fit(block.row.value, '700', size, inner - indent, 2);

        return { block, size: placed.size, lines: placed.lines, indent, height: placed.size * (1.3 + (placed.lines.length - 1) * 1.15) };
    });
    let scale = 1;
    let laid = plan(scale);
    const total = () => laid.reduce((sum, entry) => sum + entry.height, 0);
    while (total() > height - 1 && scale > 0.6) {
        scale -= 0.04;
        laid = plan(scale);
    }
    // What room is left is shared between the lines, so a short slip does not crowd at the top.
    const space = Math.max(0, Math.min(2.2, (height - 0.8 - total()) / Math.max(laid.length, 1)));

    let y = 0.4 + space / 2;
    for (const entry of laid) {
        const { block } = entry;
        if (block.kind === 'numbers') {
            const box = { x: pad, y: y + 0.2, width: inner, height: entry.height - 0.6 };
            const split = inner * 0.3;
            draw.frame(box);
            draw.line(box.x + split, box.y, box.x + split, box.y + box.height, 0.35);
            [[content.serial, box.x, split], [content.voterNo, box.x + split, inner - split]].forEach(([value, x, span]) => {
                const { label, value: number } = value as Row;
                const middle = (x as number) + (span as number) / 2;
                if (design.stackedNumbers) {
                    draw.centred(label, '400', design.text.label * scale, middle, box.y + design.text.label * scale * 1.05, (span as number) - 1);
                    draw.centred(number, '700', entry.size, middle, box.y + box.height - entry.size * 0.22, (span as number) - 1.5);
                } else {
                    draw.centred(label + ': ' + number, '700', entry.size * 0.95, middle, box.y + box.height - entry.size * 0.34, (span as number) - 1.5);
                }
            });
        } else {
            const baseline = y + entry.size;
            draw.left(block.row.label + ':', '400', design.text.row * scale * 0.95, pad, baseline);
            entry.lines.forEach((line, index) => draw.left(line, '700', entry.size, pad + entry.indent, baseline + index * entry.size * 1.15, inner - entry.indent));
        }
        y += entry.height + space;
    }
}

/** One whole slip, as the PDF puts it together. */
export function drawCandidateSlip(canvas: HTMLCanvasElement, design: Design, candidate: Candidate, pictures: Pictures, voter: Voter, lang: SlipLang, date: string, printer: Printer | null, dpi = 300): void {
    drawStatic(canvas, design, candidate, pictures, lang, printer, dpi);
    const data = document.createElement('canvas');
    drawData(data, design, slipLines(voter, lang, date), dpi);
    const unit = canvas.width / design.width;
    const box = design.data;
    canvas.getContext('2d')?.drawImage(data, box.x * unit, box.y * unit, box.width * unit, box.height * unit);
    data.width = data.height = 0;
}
