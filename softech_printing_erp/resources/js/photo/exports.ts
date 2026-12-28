import { millimetresPerInch, trimLines, type Dimensions, type Line, type Point, type Sheet } from './geometry';

function jpegDensity(buffer: ArrayBuffer, dpi: number): Blob {
    const source = new Uint8Array(buffer);
    const view = new DataView(buffer);
    if (view.getUint16(2) === 0xffe0 && String.fromCharCode(...source.subarray(6, 11)) === 'JFIF\0') {
        source[13] = 1;
        view.setUint16(14, dpi);
        view.setUint16(16, dpi);
        return new Blob([source], { type: 'image/jpeg' });
    }

    const segment = new Uint8Array([0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0]);
    const header = new DataView(segment.buffer);
    header.setUint16(12, dpi);
    header.setUint16(14, dpi);
    return new Blob([source.subarray(0, 2), segment, source.subarray(2)], { type: 'image/jpeg' });
}

function crc32(bytes: Uint8Array): number {
    let crc = 0xffffffff;
    for (const byte of bytes) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit++) {
            crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
        }
    }
    return (crc ^ 0xffffffff) >>> 0;
}

function pngDensity(buffer: ArrayBuffer, dpi: number): Blob {
    const source = new Uint8Array(buffer);
    const type = new TextEncoder().encode('pHYs');
    const chunk = new Uint8Array(21);
    const view = new DataView(chunk.buffer);
    const perMetre = Math.round(dpi * 1000 / millimetresPerInch);
    view.setUint32(0, 9);
    chunk.set(type, 4);
    view.setUint32(8, perMetre);
    view.setUint32(12, perMetre);
    chunk[16] = 1;
    view.setUint32(17, crc32(chunk.subarray(4, 17)));

    const sourceView = new DataView(buffer);
    let offset = 8;
    while (offset + 12 <= source.length) {
        const length = sourceView.getUint32(offset);
        const name = String.fromCharCode(...source.subarray(offset + 4, offset + 8));
        if (name === 'pHYs' || name === 'IDAT') {
            const end = name === 'pHYs' ? offset + length + 12 : offset;
            return new Blob([source.subarray(0, offset), chunk, source.subarray(end)], { type: 'image/png' });
        }
        offset += length + 12;
    }

    throw new Error('PNG density');
}

export async function withDensity(blob: Blob, dpi: number): Promise<Blob> {
    const bytes = await blob.arrayBuffer();
    return blob.type === 'image/jpeg' ? jpegDensity(bytes, dpi) : pngDensity(bytes, dpi);
}

const points = (mm: number) => (mm * 72 / millimetresPerInch).toFixed(5);

export function sheetPdf(jpeg: ArrayBuffer, size: Dimensions, sheet: Sheet, marks: boolean): Blob {
    return imagePagePdf([{ jpeg, size, boxes: photoBoxes(sheet) }], sheet.paper, marks ? trimLines(sheet) : []);
}

export type ImageBox = Dimensions & Point;

/** A JPEG, or a black-and-white picture of one bit a dot packed with zlib (`bits`). */
type PdfImage = ({ jpeg: ArrayBuffer; bits?: never } | { bits: ArrayBuffer; jpeg?: never }) & { size: Dimensions; boxes: ImageBox[] };
type PdfPage = { images: PdfImage[]; paper: Dimensions; marks?: Line[]; rotation?: number };

export function imagePagePdf(images: PdfImage[], paper: Dimensions, marks: Line[] = []): Blob {
    return imageDocumentPdf([{ images, paper, marks }]);
}

export function imageDocumentPdf(pages: PdfPage[]): Blob {
    const encoder = new TextEncoder();
    const pieces: BlobPart[] = [];
    const offsets: number[] = [];
    let byteLength = 0;

    function append(part: string | ArrayBuffer) {
        const bytes = typeof part === 'string' ? encoder.encode(part) : part;
        byteLength += bytes.byteLength;
        pieces.push(bytes);
    }

    function object(body: string, stream?: ArrayBuffer | string) {
        offsets.push(byteLength);
        append(String(offsets.length) + ' 0 obj\n' + body + '\n');
        if (stream !== undefined) {
            append('stream\n');
            append(stream);
            append('\nendstream\n');
        }
        append('endobj\n');
    }

    append('%PDF-1.4\n');
    object('<< /Type /Catalog /Pages 2 0 R >>');
    // A picture whose bytes are the very same as an earlier page's is written once and placed again.
    const written = new Map<ArrayBuffer, number>();
    let nextId = 3;
    const planned = pages.map(({ images }) => {
        const pageId = nextId++;
        const fresh: PdfImage[] = [];
        const ids = images.map((image) => {
            const data = image.bits ?? image.jpeg;
            let id = written.get(data);
            if (id === undefined) {
                id = nextId++;
                written.set(data, id);
                fresh.push(image);
            }
            return id;
        });
        return { pageId, ids, fresh, contentId: nextId++ };
    });
    object('<< /Type /Pages /Count ' + pages.length + ' /Kids [' + planned.map(({ pageId }) => pageId + ' 0 R').join(' ') + '] >>');

    for (const [number, { images, paper, marks = [], rotation = 0 }] of pages.entries()) {
        const { ids, fresh, contentId } = planned[number];
        const imageResources = ids.map((id, index) => '/Copy' + index + ' ' + id + ' 0 R').join(' ');
        const placements = images.flatMap(({ boxes }, index) => boxes.map(({ x, y, width, height }) =>
            ['q', points(width), '0 0', points(height), points(x), points(paper.height - y - height), 'cm /Copy' + index + ' Do Q'].join(' '),
        ));
        const lines = marks.map(({ from, to }) =>
            [points(from.x), points(paper.height - from.y), 'm', points(to.x), points(paper.height - to.y), 'l S'].join(' '),
        );
        const content = [...placements, '0.35 G 0.35 w', ...lines].join('\n');
        object('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + points(paper.width) + ' ' + points(paper.height)
            + ']' + (rotation ? ' /Rotate ' + rotation : '')
            + ' /Resources << /XObject << ' + imageResources + ' >> >> /Contents ' + contentId + ' 0 R >>');
        for (const { jpeg, bits, size } of fresh) {
            const data = bits ?? jpeg;
            const coded = bits ? ' /ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /FlateDecode' : ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode';
            object('<< /Type /XObject /Subtype /Image /Width ' + size.width + ' /Height ' + size.height + coded + ' /Length ' + data.byteLength + ' >>', data);
        }
        object('<< /Length ' + encoder.encode(content).byteLength + ' >>', content);
    }

    const xref = byteLength;
    append('xref\n0 ' + (offsets.length + 1) + '\n0000000000 65535 f \n');
    for (const offset of offsets) {
        append(String(offset).padStart(10, '0') + ' 00000 n \n');
    }
    append('trailer\n<< /Size ' + (offsets.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');

    return new Blob(pieces, { type: 'application/pdf' });
}

export function downloadPhoto(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function printPhotoSheet(blob: Blob, sheet: Sheet, marks: boolean, title: string): Promise<void> {
    await printImagePage([{ blob, boxes: photoBoxes(sheet) }], sheet.paper, title, marks ? trimLines(sheet) : []);
}

function photoBoxes({ photo, positions }: Sheet): ImageBox[] {
    return positions.map((position) => ({ ...position, ...photo }));
}

type PrintableImage = { blob: Blob; boxes: ImageBox[] };

export async function printImagePage(images: PrintableImage[], paper: Dimensions, title: string, marks: Line[] = []): Promise<void> {
    const frame = document.createElement('iframe');
    frame.title = title;
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;inset:auto auto 0 0';
    document.body.append(frame);
    const urls = images.map(({ blob }) => URL.createObjectURL(blob));
    const cleanup = () => {
        urls.forEach((url) => URL.revokeObjectURL(url));
        frame.remove();
    };

    try {
        const page = frame.contentDocument;
        const window = frame.contentWindow;
        if (!page || !window) throw new Error('print');
        page.title = title;
        const style = page.createElement('style');
        style.textContent = '@page{size:' + paper.width + 'mm ' + paper.height + 'mm;margin:0}'
            + 'html,body{margin:0;padding:0}img,i{position:absolute;display:block}i{border:solid #595959;border-width:0}';
        page.head.append(style);
        const photos = images.flatMap(({ boxes }, index) => boxes.map(({ x, y, width, height }) => {
            const image = page.createElement('img');
            Object.assign(image.style, {
                left: x + 'mm', top: y + 'mm', width: width + 'mm', height: height + 'mm',
            });
            image.src = urls[index];
            page.body.append(image);
            return image;
        }));
        for (const { from, to } of marks) {
            const line = page.createElement('i');
            Object.assign(line.style, {
                left: from.x + 'mm', top: from.y + 'mm', width: to.x - from.x + 'mm', height: to.y - from.y + 'mm',
                borderTopWidth: from.y === to.y ? '0.12mm' : '0', borderLeftWidth: from.x === to.x ? '0.12mm' : '0',
            });
            page.body.append(line);
        }
        await Promise.all(photos.map((image) => image.decode()));
        window.addEventListener('afterprint', cleanup, { once: true });
        window.focus();
        window.print();
    } catch (error) {
        cleanup();
        throw error;
    }
}
