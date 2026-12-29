/* The printing PDFs: cards on a sheet, folded booklets, N-up sheets and poster tiles. */
import { bookletSheets, nupGrids, nupSides, type Binding, type Flow, type PerSide } from './booklet';
import { artworkSize, pageCount, sheetWriter, type Artwork } from './artwork';
import { pdfPainter } from './draw';
import { cutMarks, mirrored, sheetPapers, turned, type Box, type Grid, type Size } from './layout';
import { posterMargin, tiling } from './poster';

/** Whether a design was made with the bleed around it: its shape is compared with both. */
export function hasBleed(artwork: Artwork, index: number, card: Size, bleed: number): boolean {
    if (bleed <= 0) return false;
    const size = artworkSize(artwork, index);
    const shape = (entry: Size) => Math.max(entry.width, entry.height) / Math.min(entry.width, entry.height);
    // A PDF page knows its size in millimetres; a picture only its shape.
    if (artwork.kind === 'pdf') {
        const longest = Math.max(size.width, size.height);

        return longest > Math.max(card.width, card.height) + bleed;
    }
    const withBleed = { width: card.width + 2 * bleed, height: card.height + 2 * bleed };

    return Math.abs(shape(size) - shape(withBleed)) < Math.abs(shape(size) - shape(card));
}

/** The part of a card's surroundings its artwork may reach: the whole bleed outwards, half the gap towards a neighbour. */
export function bleedClip(box: Box, block: Box[], gap: number, bleed: number): Box {
    const near = Math.min(bleed, gap / 2);
    const reach = (hasNeighbour: boolean) => hasNeighbour ? near : bleed;
    const left = reach(block.some((other) => other.x < box.x - 0.01));
    const right = reach(block.some((other) => other.x > box.x + 0.01));
    const top = reach(block.some((other) => other.y < box.y - 0.01));
    const bottom = reach(block.some((other) => other.y > box.y + 0.01));

    return { x: box.x - left, y: box.y - top, width: box.width + left + right, height: box.height + top + bottom };
}

export type CardSheetJob = { front: Artwork; back: Artwork | null; grid: Grid; gap: number; bleed: number; marks: boolean };

/**
 * A design of one page fills one sheet, printed as many times as needed. A file of several different cards is laid out
 * one card after another over as many sheets as they take. With two sides, each front sheet is followed by its back,
 * mirrored so the two meet when the paper is turned over left to right.
 */
export async function cardSheetPdf({ front, back, grid, gap, bleed, marks }: CardSheetJob): Promise<Blob> {
    const writer = await sheetWriter();
    const per = grid.positions.length;
    const different = pageCount(front);
    const sheets = different > 1 ? Math.ceil(different / per) : 1;
    const paper = grid.paper;

    for (let sheet = 0; sheet < sheets; sheet++) {
        for (const side of back ? ['front', 'back'] as const : ['front'] as const) {
            const artwork = side === 'front' ? front : back!;
            const page = writer.addPage(paper);
            const positions = side === 'front' ? grid.positions : grid.positions.map((box) => mirrored(box, paper));
            for (let place = 0; place < per; place++) {
                const card = different > 1 ? sheet * per + place : 0;
                if (card >= different && different > 1) break;
                const box = positions[place];
                const index = card % pageCount(artwork);
                const size = artworkSize(artwork, index);
                // A design drawn the other way round is turned to lie along the card.
                const turn = (size.width > size.height) !== (box.width > box.height) ? 90 : 0;
                const around = hasBleed(artwork, index, grid.cellTurned ? turned(grid.cell) : grid.cell, bleed);
                await writer.place(page, paper.height, artwork, index, {
                    box: around ? { x: box.x - bleed, y: box.y - bleed, width: box.width + 2 * bleed, height: box.height + 2 * bleed } : box,
                    clip: around ? bleedClip(box, positions, gap, bleed) : box,
                    fit: 'cover',
                    turn,
                });
            }
            if (marks) writer.lines(page, paper.height, cutMarks(positions, paper, bleed));
        }
    }

    return writer.blob();
}

export const bookletPapers = { a4: sheetPapers.a4, a3: sheetPapers.a3, legal: sheetPapers.legal };
export type BookletPaper = keyof typeof bookletPapers;

/** Sheets folded in the middle: the paper lies on its side with a page in each half. */
export async function bookletPdf(source: Artwork, paper: BookletPaper, binding: Binding): Promise<Blob> {
    const writer = await sheetWriter();
    const sheet = turned(bookletPapers[paper]);
    const half = { width: sheet.width / 2, height: sheet.height };
    const total = pageCount(source);

    for (const faces of bookletSheets(total, binding)) {
        for (const face of [faces.front, faces.back]) {
            const page = writer.addPage(sheet);
            for (const [column, number] of face.entries()) {
                if (number > total) continue;
                await writer.place(page, sheet.height, source, number - 1, { box: { x: column * half.width, y: 0, ...half }, fit: 'contain' });
            }
        }
    }

    return writer.blob();
}

const nupMargin = 5;
const nupGap = 3;
const numberRoom = 5;

export type NupJob = { per: PerSide; flow: Flow; border: boolean; numbers: ((page: number) => string) | null };

/** Where each place of an N-up side lies on A4; two to a side stand beside each other on the paper turned. */
export function nupLayout(per: PerSide): { sheet: Size; cells: Box[] } {
    const { columns, rows } = nupGrids[per];
    const sheet = columns > rows ? turned(sheetPapers.a4) : sheetPapers.a4;
    const width = (sheet.width - 2 * nupMargin - (columns - 1) * nupGap) / columns;
    const height = (sheet.height - 2 * nupMargin - (rows - 1) * nupGap) / rows;
    const cells = Array.from({ length: columns * rows }, (_, index) => ({
        x: nupMargin + (index % columns) * (width + nupGap), y: nupMargin + Math.floor(index / columns) * (height + nupGap), width, height,
    }));

    return { sheet, cells };
}

export async function nupPdf(source: Artwork, { per, flow, border, numbers }: NupJob): Promise<Blob> {
    const writer = await sheetWriter();
    const { sheet, cells } = nupLayout(per);
    const paint = pdfPainter(writer.document, writer.lib);

    for (const side of nupSides(pageCount(source), per, flow)) {
        const page = writer.addPage(sheet);
        for (const [place, number] of side.entries()) {
            if (!number) continue;
            const cell = cells[place];
            const room = numbers ? { ...cell, height: cell.height - numberRoom } : cell;
            const size = artworkSize(source, number - 1);
            const scale = Math.min(room.width / size.width, room.height / size.height);
            const box = {
                width: size.width * scale, height: size.height * scale,
                x: room.x + (room.width - size.width * scale) / 2, y: room.y + (room.height - size.height * scale) / 2,
            };
            await writer.place(page, sheet.height, source, number - 1, { box, fit: 'contain' });
            if (border) {
                await paint(page, sheet.height, [{ kind: 'rect', ...box, stroke: '#64748b', line: 0.2 }]);
            }
            if (numbers) {
                await paint(page, sheet.height, [{ kind: 'text', x: cell.x + cell.width / 2, y: cell.y + cell.height - numberRoom / 2, text: numbers(number), size: 3, color: '#334155', align: 'center' }]);
            }
        }
    }

    return writer.blob();
}

export type PosterJob = { poster: Size; paper: Size; overlap: number; fit: 'cover' | 'contain'; marks: boolean; labels: boolean };

export async function posterPdf(source: Artwork, { poster, paper, overlap, fit, marks, labels }: PosterJob): Promise<Blob> {
    const writer = await sheetWriter();
    const cut = tiling(poster, paper, overlap);
    const paint = pdfPainter(writer.document, writer.lib);
    const sheet = cut.paper;

    for (const tile of cut.tiles) {
        const page = writer.addPage(sheet);
        const window = { x: posterMargin, y: posterMargin, width: tile.width, height: tile.height };
        // The whole poster is laid behind the page, moved so that this tile's part shows in the window.
        await writer.place(page, sheet.height, source, 0, {
            box: { x: posterMargin - tile.x, y: posterMargin - tile.y, ...poster }, clip: window, fit,
        });
        if (marks) {
            const right = window.x + window.width;
            const bottom = window.y + window.height;
            const inside = posterMargin - 1;
            writer.lines(page, sheet.height, [window.x, right].flatMap((x) => [
                { from: { x, y: window.y - inside }, to: { x, y: window.y } }, { from: { x, y: bottom }, to: { x, y: bottom + inside } },
            ]).concat([window.y, bottom].flatMap((y) => [
                { from: { x: window.x - inside, y }, to: { x: window.x, y } }, { from: { x: right, y }, to: { x: right + inside, y } },
            ])));
        }
        if (labels) {
            await paint(page, sheet.height, [{ kind: 'text', x: window.x + window.width / 2, y: posterMargin / 2, text: tile.label, size: 3, color: '#111111', bold: true, align: 'center' }]);
        }
    }

    return writer.blob();
}
