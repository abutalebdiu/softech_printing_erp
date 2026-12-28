export type Dimensions = { width: number; height: number };
export type Point = { x: number; y: number };
export type Line = { from: Point; to: Point };

export const photoSizes = {
    '35x45': { width: 35, height: 45 },
    '2x2': { width: 50.8, height: 50.8 },
    '30x40': { width: 30, height: 40 },
    '45x55': { width: 45, height: 55 },
    '35x50': { width: 35, height: 50 },
    // 3R (3.5 × 5 inch): the lab print the passport office asks for a child under six.
    '3r': { width: 88.9, height: 127 },
} satisfies Record<string, Dimensions>;

export const papers = {
    a4: { width: 210, height: 297 },
    '4r': { width: 101.6, height: 152.4 },
    '3r': { width: 88.9, height: 127 },
} satisfies Record<string, Dimensions>;

export type Sheet = { paper: Dimensions; photo: Dimensions; capacity: number; positions: Point[] };

export const millimetresPerInch = 25.4;

export function pixels(size: Dimensions, dpi: number): Dimensions {
    return {
        width: Math.round(size.width * dpi / millimetresPerInch),
        height: Math.round(size.height * dpi / millimetresPerInch),
    };
}

export function millimetres(input: string): number | null {
    const value = input.trim().replace(/[০-৯]/g, (digit) => String('০১২৩৪৫৬৭৮৯'.indexOf(digit)));
    if (!/^[0-9]{1,3}(?:\.[0-9])?$/.test(value)) return null;
    const number = Number(value);

    return number >= 10 && number <= 120 ? number : null;
}

export function cropFrame(source: Dimensions, target: Dimensions, rotation: number, zoom: number) {
    const rotated = rotation % 180 !== 0;
    const width = rotated ? source.height : source.width;
    const height = rotated ? source.width : source.height;
    const scale = Math.max(target.width / width, target.height / height) * zoom / 100;

    return {
        scale,
        maxX: Math.max(0, (width * scale - target.width) / 2),
        maxY: Math.max(0, (height * scale - target.height) / 2),
    };
}

export function layoutSheet(paper: Dimensions, photo: Dimensions, copies: number): Sheet {
    // A print as large as the paper, such as 3R on 3R paper, has no margin to keep.
    if (photo.width === paper.width && photo.height === paper.height) {
        return { paper, photo, capacity: 1, positions: copies >= 1 ? [{ x: 0, y: 0 }] : [] };
    }
    const margin = 5;
    const gap = 3;
    const columns = Math.floor((paper.width - 2 * margin + gap) / (photo.width + gap));
    const rows = Math.floor((paper.height - 2 * margin + gap) / (photo.height + gap));
    const capacity = Math.max(0, columns) * Math.max(0, rows);
    const count = Math.min(copies, capacity);
    if (count < 1) return { paper, photo, capacity, positions: [] };

    const usedRows = Math.ceil(count / columns);
    const top = (paper.height - usedRows * photo.height - (usedRows - 1) * gap) / 2;
    const positions = Array.from({ length: count }, (_, index) => {
        const row = Math.floor(index / columns);
        const rowCount = Math.min(columns, count - row * columns);
        const left = (paper.width - rowCount * photo.width - (rowCount - 1) * gap) / 2;

        return { x: left + index % columns * (photo.width + gap), y: top + row * (photo.height + gap) };
    });

    return { paper, photo, capacity, positions };
}

export function trimLines(sheet: Sheet): Line[] {
    return sheet.positions.flatMap(({ x, y }) => {
        const right = x + sheet.photo.width;
        const bottom = y + sheet.photo.height;

        return [
            { from: { x: x - 1.4, y }, to: { x: x - 0.4, y } },
            { from: { x: x - 1.4, y: bottom }, to: { x: x - 0.4, y: bottom } },
            { from: { x: right + 0.4, y }, to: { x: right + 1.4, y } },
            { from: { x: right + 0.4, y: bottom }, to: { x: right + 1.4, y: bottom } },
            { from: { x, y: y - 1.4 }, to: { x, y: y - 0.4 } },
            { from: { x: right, y: y - 1.4 }, to: { x: right, y: y - 0.4 } },
            { from: { x, y: bottom + 0.4 }, to: { x, y: bottom + 1.4 } },
            { from: { x: right, y: bottom + 0.4 }, to: { x: right, y: bottom + 1.4 } },
        ];
    });
}
