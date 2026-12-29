/* The press file of a memo book: every leaf on its printing sheet, carrying its own number. Browser only. */
import { loadFonts, pdfPainter, textWidth, type Picture, type Shape } from '../press/draw';
import { cutMarks, millimetrePoints } from '../press/layout';
import { memoPlaces, memoShapes, memoSizes, serialAt, serialSpot, type MemoDesign, type MemoPlan, type MemoWords } from './design';

export const serialColor = '#b91c1c';

export type MemoJob = {
    design: MemoDesign;
    words: MemoWords;
    logo: Picture | null;
    plan: MemoPlan;
    copies: 1 | 2;
    /** How a number is written on the leaf. */
    number: (value: number) => string;
};

export async function memoPdf({ design, words, logo, plan, copies, number }: MemoJob): Promise<Blob> {
    const lib = await import('pdf-lib');
    const leaf = memoSizes[design.size];
    const { sheet } = leaf;
    const spot = serialSpot(design.size);
    const places = memoPlaces(design.size);
    const marks: Shape[] = cutMarks(places, sheet).map(({ from, to }) => ({ kind: 'line', x1: from.x, y1: from.y, x2: to.x, y2: to.y, stroke: '#111111', line: 0.1 }));
    const point = (mm: number) => mm * millimetrePoints;

    // The leaf is drawn once for each kind of copy and then only placed, so thousands of leaves stay a small file.
    const stock = await lib.PDFDocument.create();
    const paintLeaf = pdfPainter(stock, lib);
    for (const copy of copies === 2 ? ['original', 'duplicate'] as const : ['original'] as const) {
        await paintLeaf(stock.addPage([point(leaf.width), point(leaf.height)]), leaf.height, memoShapes(design, words, logo, copy));
    }
    const output = await lib.PDFDocument.create();
    const leaves = await output.embedPdf(await stock.save(), stock.getPageIndices());
    const paint = pdfPainter(output, lib);

    // A number is put together from its figures, so ten small pictures serve every number of the book.
    const widths = new Map<string, number>();
    const written = (value: number, x: number, y: number): Shape[] => {
        let left = x;

        return [...number(value)].map((figure) => {
            let width = widths.get(figure);
            if (width === undefined) {
                width = textWidth(figure, spot.size, true);
                widths.set(figure, width);
            }
            const shape: Shape = { kind: 'text', x: left, y, text: figure, size: spot.size, color: serialColor, bold: true };
            left += width;

            return shape;
        });
    };
    await loadFonts([{ kind: 'text', x: 0, y: 0, text: number(1234567890), size: spot.size, color: serialColor, bold: true }]);

    for (const [copy, stockLeaf] of leaves.entries()) {
        for (let index = 0; index < plan.sheetsPerCopy; index++) {
            const page = output.addPage([point(sheet.width), point(sheet.height)]);
            const figures: Shape[] = [];
            for (const [place, box] of places.entries()) {
                const value = serialAt(plan, index, place);
                if (value === null) continue;
                page.drawPage(stockLeaf, { x: point(box.x), y: point(sheet.height - box.y - box.height), width: point(box.width), height: point(box.height) });
                figures.push(...written(value, box.x + spot.x, box.y + spot.y));
            }
            await paint(page, sheet.height, [...figures, ...marks]);
            // Now and then the page is let breathe, so that a long book does not look stuck.
            if ((copy * plan.sheetsPerCopy + index) % 100 === 99) await new Promise((resolve) => setTimeout(resolve));
        }
    }

    return new Blob([await output.save() as BlobPart], { type: 'application/pdf' });
}
