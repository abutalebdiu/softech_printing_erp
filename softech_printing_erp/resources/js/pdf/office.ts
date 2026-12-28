/**
 * Writes the smallest Word (.docx) and Excel (.xlsx) files that hold the text of a PDF: the XML parts Office needs, in
 * a ZIP without compression. No library is used and nothing is sent anywhere. All text is written as text, so a cell
 * that starts with "=" is never a formula. It keeps no value import from another file.
 */
import type { Paragraph } from './textLayout';

export type ZipEntry = { name: string; text: string } | { name: string; data: Uint8Array<ArrayBuffer> };

/** The most characters Excel holds in one cell. */
export const CELL_LIMIT = 32767;

const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
    let crc = byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);

    return crc >>> 0;
});

export function crc32(bytes: Uint8Array): number {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];

    return (crc ^ 0xffffffff) >>> 0;
}

/**
 * A ZIP archive with every file stored as it is, as the pieces it is made of, so that a `Blob` of large files (page
 * pictures) needs no second copy of them. Names are UTF-8 and the date is fixed at 1 January 1980.
 */
export function zipParts(entries: ZipEntry[]): Uint8Array<ArrayBuffer>[] {
    const encoder = new TextEncoder();
    const local: Uint8Array<ArrayBuffer>[] = [];
    const central: Uint8Array<ArrayBuffer>[] = [];
    let offset = 0;

    for (const entry of entries) {
        const name = encoder.encode(entry.name);
        const data = 'data' in entry ? entry.data : encoder.encode(entry.text);
        const crc = crc32(data);
        const header = new Uint8Array(30 + name.length);
        const head = new DataView(header.buffer);
        head.setUint32(0, 0x04034b50, true);
        head.setUint16(4, 20, true);
        head.setUint16(6, 0x0800, true);
        head.setUint16(12, 0x21, true);
        head.setUint32(14, crc, true);
        head.setUint32(18, data.length, true);
        head.setUint32(22, data.length, true);
        head.setUint16(26, name.length, true);
        header.set(name, 30);

        const record = new Uint8Array(46 + name.length);
        const view = new DataView(record.buffer);
        view.setUint32(0, 0x02014b50, true);
        view.setUint16(4, 20, true);
        // From "version needed" to "name length" the two headers are the same.
        record.set(header.subarray(4, 30), 6);
        view.setUint32(42, offset, true);
        record.set(name, 46);

        local.push(header, data);
        central.push(record);
        offset += header.length + data.length;
    }

    const size = central.reduce((total, record) => total + record.length, 0);
    const end = new Uint8Array(22);
    const view = new DataView(end.buffer);
    view.setUint32(0, 0x06054b50, true);
    view.setUint16(8, entries.length, true);
    view.setUint16(10, entries.length, true);
    view.setUint32(12, size, true);
    view.setUint32(16, offset, true);

    return [...local, ...central, end];
}

/** The same archive in one piece. */
export function zip(entries: ZipEntry[]): Uint8Array<ArrayBuffer> {
    const parts = zipParts(entries);
    const output = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
    let at = 0;
    for (const part of parts) {
        output.set(part, at);
        at += part.length;
    }

    return output;
}

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

/** Drops the characters XML forbids (controls and lone halves of a pair) and escapes the rest. */
export function xml(text: string): string {
    return text
        .replace(/[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu, '')
        .replace(/[&<>"']/g, (character) => entities[character]);
}

const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const relationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const contentType = 'application/vnd.openxmlformats-officedocument.';

function rels(targets: { type: string; target: string }[]): string {
    return declaration + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + targets.map(({ type, target }, index) => '<Relationship Id="rId' + (index + 1) + '" Type="' + relationships + '/' + type + '" Target="' + target + '"/>').join('')
        + '</Relationships>';
}

function contentTypes(parts: { name: string; type: string }[]): string {
    return declaration + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        + '<Default Extension="xml" ContentType="application/xml"/>'
        + parts.map(({ name, type }) => '<Override PartName="/' + name + '" ContentType="' + contentType + type + '+xml"/>').join('')
        + '</Types>';
}

/** Width of the text on an A4 page with 2 cm margins, in twentieths of a point. */
const TEXT_WIDTH = 9638;

function wordParagraph({ cells, size }: Paragraph, newPage: boolean): string {
    // Word counts font size in half points. Very small or very large print is brought into a readable range.
    const half = Math.round(Math.min(36, Math.max(8, size)) * 2);
    const run = '<w:rPr><w:sz w:val="' + half + '"/><w:szCs w:val="' + half + '"/></w:rPr>';
    let last = 0;
    const stops = cells.slice(1).map((cell) => Math.round(cell.offset * 20)).filter((position) => {
        if (position <= last || position >= TEXT_WIDTH) return false;
        last = position;

        return true;
    });
    const properties = (newPage ? '<w:pageBreakBefore/>' : '')
        + (stops.length ? '<w:tabs>' + stops.map((position) => '<w:tab w:val="left" w:pos="' + position + '"/>').join('') + '</w:tabs>' : '');

    return '<w:p>' + (properties ? '<w:pPr>' + properties + '</w:pPr>' : '')
        + cells.map((cell, index) => '<w:r>' + run + (index ? '<w:tab/>' : '') + '<w:t xml:space="preserve">' + xml(cell.text) + '</w:t></w:r>').join('')
        + '</w:p>';
}

/** One entry per PDF page that had text. Each page after the first starts on a new page. */
export function docx(pages: Paragraph[][]): Uint8Array<ArrayBuffer> {
    const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const body = pages.map((page, number) => page.map((paragraph, index) => wordParagraph(paragraph, number > 0 && index === 0)).join('')).join('');

    return zip([
        {
            name: '[Content_Types].xml',
            text: contentTypes([
                { name: 'word/document.xml', type: 'wordprocessingml.document.main' },
                { name: 'word/styles.xml', type: 'wordprocessingml.styles' },
            ]),
        },
        { name: '_rels/.rels', text: rels([{ type: 'officeDocument', target: 'word/document.xml' }]) },
        { name: 'word/_rels/document.xml.rels', text: rels([{ type: 'styles', target: 'styles.xml' }]) },
        {
            name: 'word/styles.xml',
            text: declaration + '<w:styles xmlns:w="' + word + '"><w:docDefaults><w:rPrDefault><w:rPr>'
                // Bangla is a "complex script" to Word, which takes its font from w:cs.
                + '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Nirmala UI" w:eastAsia="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/>'
                + '<w:lang w:val="en-US" w:bidi="bn-BD"/></w:rPr></w:rPrDefault>'
                + '<w:pPrDefault><w:pPr><w:spacing w:after="120"/></w:pPr></w:pPrDefault></w:docDefaults>'
                + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>',
        },
        {
            name: 'word/document.xml',
            text: declaration + '<w:document xmlns:w="' + word + '"><w:body>' + body
                + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>'
                + '</w:body></w:document>',
        },
    ]);
}

export type SheetData = { name: string; rows: string[][] };

/** A, B, …, Z, AA, AB, … */
export function columnName(index: number): string {
    let name = '';
    for (let number = index + 1; number > 0; number = Math.floor((number - 1) / 26)) {
        name = String.fromCharCode(65 + ((number - 1) % 26)) + name;
    }

    return name;
}

function cellText(text: string): string {
    // Excel reads "_x0041_" inside a string as the letter A, so an underscore that opens such a run is itself escaped.
    return xml(text.slice(0, CELL_LIMIT).replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_'));
}

function worksheet(rows: string[][]): string {
    const widths: number[] = [];
    for (const row of rows) row.forEach((text, index) => { widths[index] = Math.max(widths[index] ?? 8, Math.min(60, text.length + 2)); });
    const data = rows.map((row, number) => '<row r="' + (number + 1) + '">' + row.map((text, index) => (text === '' ? ''
        : '<c r="' + columnName(index) + (number + 1) + '" t="inlineStr"><is><t xml:space="preserve">' + cellText(text) + '</t></is></c>')).join('') + '</row>').join('');

    return declaration + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        + (widths.length ? '<cols>' + widths.map((width, index) => '<col min="' + (index + 1) + '" max="' + (index + 1) + '" width="' + width + '" customWidth="1"/>').join('') + '</cols>' : '')
        + '<sheetData>' + data + '</sheetData></worksheet>';
}

/** One sheet per PDF page that had text. Sheet names must differ and hold no more than 31 characters. */
export function xlsx(sheets: SheetData[]): Uint8Array<ArrayBuffer> {
    const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const files = sheets.map((_, index) => 'worksheets/sheet' + (index + 1) + '.xml');

    return zip([
        {
            name: '[Content_Types].xml',
            text: contentTypes([
                { name: 'xl/workbook.xml', type: 'spreadsheetml.sheet.main' },
                { name: 'xl/styles.xml', type: 'spreadsheetml.styles' },
                ...files.map((file) => ({ name: 'xl/' + file, type: 'spreadsheetml.worksheet' })),
            ]),
        },
        { name: '_rels/.rels', text: rels([{ type: 'officeDocument', target: 'xl/workbook.xml' }]) },
        {
            name: 'xl/workbook.xml',
            text: declaration + '<workbook xmlns="' + main + '" xmlns:r="' + relationships + '"><sheets>'
                + sheets.map((sheet, index) => '<sheet name="' + xml(sheet.name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31)) + '" sheetId="' + (index + 1) + '" r:id="rId' + (index + 1) + '"/>').join('')
                + '</sheets></workbook>',
        },
        {
            name: 'xl/_rels/workbook.xml.rels',
            text: rels([...files.map((file) => ({ type: 'worksheet', target: file })), { type: 'styles', target: 'styles.xml' }]),
        },
        {
            name: 'xl/styles.xml',
            text: declaration + '<styleSheet xmlns="' + main + '"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>'
                + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
                + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
                + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
                + '<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>'
                + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
        },
        ...sheets.map((sheet, index) => ({ name: 'xl/' + files[index], text: worksheet(sheet.rows) })),
    ]);
}
