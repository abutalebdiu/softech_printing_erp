/**
 * The Word (.docx) copy of a CV, biodata or letter (FR 07-12). It holds what the preview shows, in one column whatever the
 * layout, so that it is easy to edit and a screening program reads it in order. It is written in the browser and nothing is
 * sent anywhere. All text is written as text. The imports name their ".ts" files so that the tests can run this with Node.
 */
import { crc32, xml, zip } from '../pdf/office.ts';
import { bodyOrder, hasEntry, isLetter, periodText, splitList, usesPhoto, type Doc, type Entry, type Section } from './model.ts';
import { docWords } from './words.ts';

type Words = (typeof docWords)['bn'];

export const WORD_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** A4 with the 12 mm margins of the printed page, in twentieths of a point. */
const PAGE = { width: 11906, height: 16838, margin: 680 };
const TEXT_WIDTH = PAGE.width - 2 * PAGE.margin;
/** Pictures are measured in English Metric Units, 36,000 to a millimetre. */
const EMU = 36000;

type ParagraphLook = { style?: string; rule?: boolean; tab?: number; before?: number; after?: number; align?: 'right' };
type RunLook = { bold?: boolean; color?: string };
type Border = { size: number; color: string } | null;
type Picture = { bytes: Uint8Array; type: 'jpeg' | 'png'; width: number; height: number };

function run(text: string, { bold, color }: RunLook = {}): string {
    // Bangla is a "complex script" to Word, which makes it bold only with w:bCs.
    const properties = (bold === undefined ? '' : bold ? '<w:b/><w:bCs/>' : '<w:b w:val="0"/><w:bCs w:val="0"/>')
        + (color ? '<w:color w:val="' + color + '"/>' : '');

    return '<w:r>' + (properties ? '<w:rPr>' + properties + '</w:rPr>' : '')
        + text.split('\t').map((part) => '<w:t xml:space="preserve">' + xml(part) + '</w:t>').join('<w:tab/>') + '</w:r>';
}

function paragraph(content: string, { style, rule, tab, before, after, align }: ParagraphLook = {}): string {
    // Word insists on this order of the properties.
    const properties = (style ? '<w:pStyle w:val="' + style + '"/>' : '')
        + (rule ? '<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="6" w:color="1E293B"/></w:pBdr>' : '')
        + (tab ? '<w:tabs><w:tab w:val="right" w:pos="' + tab + '"/></w:tabs>' : '')
        + (before === undefined && after === undefined ? '' : '<w:spacing' + (before === undefined ? '' : ' w:before="' + before + '"') + (after === undefined ? '' : ' w:after="' + after + '"') + '/>')
        + (align ? '<w:jc w:val="' + align + '"/>' : '');

    return '<w:p>' + (properties ? '<w:pPr>' + properties + '</w:pPr>' : '') + content + '</w:p>';
}

const textParagraph = (text: string, look?: ParagraphLook, runLook?: RunLook): string => paragraph(run(text, runLook), look);
const linesOf = (text: string): string[] => text.split(/\r?\n/);
const filledLines = (text: string): string[] => linesOf(text).filter((line) => line.trim() !== '');

function edge(side: string, border: Border): string {
    return border ? '<w:' + side + ' w:val="single" w:sz="' + border.size + '" w:space="0" w:color="' + border.color + '"/>' : '<w:' + side + ' w:val="nil"/>';
}

/** A table of fixed column widths with no lines but the ones asked for. Each cell holds ready paragraphs. */
function table(widths: number[], rows: string[][], bottom: Border, between: Border = null): string {
    return '<w:tbl><w:tblPr><w:tblW w:w="' + widths.reduce((total, width) => total + width, 0) + '" w:type="dxa"/>'
        + '<w:tblBorders>' + edge('top', null) + edge('left', null) + edge('bottom', bottom) + edge('right', null) + edge('insideH', between) + edge('insideV', null) + '</w:tblBorders>'
        + '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar></w:tblPr>'
        + '<w:tblGrid>' + widths.map((width) => '<w:gridCol w:w="' + width + '"/>').join('') + '</w:tblGrid>'
        + rows.map((cells) => '<w:tr><w:trPr><w:cantSplit/></w:trPr>'
            + cells.map((content, index) => '<w:tc><w:tcPr><w:tcW w:w="' + widths[index] + '" w:type="dxa"/></w:tcPr>' + (content || '<w:p/>') + '</w:tc>').join('')
            + '</w:tr>').join('')
        + '</w:tbl>';
}

/** The size in pixels from the header of a PNG or a JPEG, or null when it cannot be found. */
function pixelSize(bytes: Uint8Array, type: Picture['type']): { width: number; height: number } | null {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (type === 'png') return bytes.length >= 24 ? { width: view.getUint32(16), height: view.getUint32(20) } : null;
    for (let at = 2; at + 9 <= bytes.length && bytes[at] === 0xff;) {
        const marker = bytes[at + 1];
        // A "start of frame" marker carries the size; C4, C8 and CC are other tables in the same range.
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
            return { width: view.getUint16(at + 7), height: view.getUint16(at + 5) };
        }
        at += 2 + view.getUint16(at + 2);
    }

    return null;
}

function readPicture(photo: string): Picture | null {
    const match = /^data:image\/(jpeg|png);base64,(.+)$/.exec(photo);
    if (!match) return null;
    try {
        const bytes = Uint8Array.from(atob(match[2]), (character) => character.charCodeAt(0));
        const type = match[1] as Picture['type'];
        const size = pixelSize(bytes, type);

        // The builder crops every photo to 3 by 4, so that is assumed when a header cannot be read.
        return { bytes, type, ...(size && size.width > 0 && size.height > 0 ? size : { width: 3, height: 4 }) };
    } catch {
        return null;
    }
}

/** The photo, as large as fits a 3 by 4 box of the given height, in line with the text. */
function drawing(picture: Picture, boxHeight: number, alt: string): string {
    const boxWidth = boxHeight * 3 / 4;
    const scale = Math.min(boxWidth / picture.width, boxHeight / picture.height);
    const size = 'cx="' + Math.round(picture.width * scale * EMU) + '" cy="' + Math.round(picture.height * scale * EMU) + '"';

    return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent ' + size + '/><wp:docPr id="1" name="Photo" descr="' + xml(alt) + '"/>'
        + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>'
        + '<pic:nvPicPr><pic:cNvPr id="1" name="photo.' + picture.type + '"/><pic:cNvPicPr/></pic:nvPicPr>'
        + '<pic:blipFill><a:blip r:embed="rIdPhoto"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
        + '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ' + size + '/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>'
        + '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
}

function header(doc: Doc, words: Words, picture: Picture | null, photoAlt: string): string {
    const { person } = doc;
    const biodata = doc.kind === 'biodata' || doc.kind === 'marriage';
    const title = doc.kind === 'marriage' ? words.marriage : doc.kind === 'biodata' ? words.biodata : '';
    const contact = [person.phone, person.email, ...filledLines(person.address)].filter((part) => part.trim() !== '').join(' | ');
    const parts = [
        { style: 'DocumentType', text: title },
        { style: 'Title', text: person.name },
        { style: 'Subtitle', text: person.headline },
        { style: undefined, text: contact },
    ].filter((part) => part.text.trim() !== '');

    if (!picture) {
        return parts.map((part, index) => textParagraph(part.text, { style: part.style, rule: index === parts.length - 1 })).join('');
    }

    const boxHeight = doc.layout === 'compact' || biodata ? 30 : doc.layout === 'modern' ? 42 : 38;
    // The column is the picture and a little room; 1,440 twentieths of a point are 25.4 mm.
    const photoColumn = Math.round(boxHeight * 3 / 4 / 25.4 * 1440) + 240;

    return table([TEXT_WIDTH - photoColumn, photoColumn], [[
        parts.map((part) => textParagraph(part.text, { style: part.style })).join(''),
        paragraph(drawing(picture, boxHeight, photoAlt), { align: 'right', after: 0 }),
    ]], { size: 12, color: '1E293B' });
}

function entries(rows: Entry[], words: Words): string {
    return rows.filter(hasEntry).map((entry) => {
        const heading = [entry.title, entry.place].filter((part) => part.trim() !== '').join(', ');
        const period = periodText(entry, words.present);
        const first = heading === '' && period === '' ? '' : paragraph(
            (heading ? run(heading) : '') + (period ? run('\t' + period, { bold: false, color: '334155' }) : ''),
            { style: heading ? 'Heading2' : undefined, tab: TEXT_WIDTH },
        );

        return first + (entry.details.trim() === '' ? '' : linesOf(entry.details).map((line) => textParagraph(line, { after: 0 })).join(''));
    }).join('');
}

function extrasTable(doc: Doc): string {
    const rows = doc.extras.filter((extra) => extra.value.trim() !== '');
    if (rows.length === 0) return '';
    const label = Math.round(TEXT_WIDTH * 0.4);
    const line = { size: 4, color: 'CBD5E1' };

    return table([label, TEXT_WIDTH - label], rows.map((extra) => [
        textParagraph(extra.label, { after: 0 }, { bold: true }),
        textParagraph(extra.value, { after: 0 }),
    ]), line, line);
}

function resume(doc: Doc, words: Words, picture: Picture | null, photoAlt: string): string {
    const summary = doc.kind === 'marriage' ? words.summaryMarriage : doc.kind === 'biodata' ? words.summaryBiodata : words.summary;
    const list = (text: string) => (splitList(text).length ? textParagraph(splitList(text).join(', ')) : '');
    const sections: Partial<Record<Section, [string, string]>> = {
        summary: [summary, doc.summary.trim() === '' ? '' : linesOf(doc.summary).map((line) => textParagraph(line, { after: 0 })).join('')],
        extras: [words.extras, extrasTable(doc)],
        experience: [words.experience, entries(doc.experience, words)],
        education: [words.education, entries(doc.education, words)],
        skills: [words.skills, list(doc.skills)],
        languages: [words.languages, list(doc.languages)],
    };

    return header(doc, words, picture, photoAlt) + bodyOrder(doc.kind).map((key) => {
        const [title, content] = sections[key] ?? ['', ''];

        return content === '' ? '' : textParagraph(title, { style: 'Heading1' }) + content;
    }).join('');
}

function letterBody(doc: Doc, words: Words): string {
    const { person, letter } = doc;
    type Line = { text: string; look?: ParagraphLook; bold?: boolean };
    const plain = (texts: string[]): Line[] => texts.filter((text) => text.trim() !== '').map((text) => ({ text }));
    const blocks: Line[][] = [
        [...(person.name ? [{ text: person.name, bold: true }] : []), ...plain([...linesOf(person.address), person.phone, person.email])],
        plain([letter.date]),
        plain([letter.recipient, letter.organization, ...linesOf(letter.address)]),
        letter.subject ? [{ text: words.subject + ': ' + letter.subject, bold: true }] : [],
        // Empty lines of the letter are kept, as the preview keeps them.
        letter.body ? linesOf(letter.body).map((text) => ({ text })) : [],
        letter.body || person.name ? [{ text: words.closing }, { text: person.name, bold: true, look: { before: 640 } }] : [],
        letter.enclosures.trim() ? [{ text: words.enclosures + ':', bold: true }, ...filledLines(letter.enclosures).map((text) => ({ text, look: { style: 'ListBullet' } }))] : [],
    ];

    return blocks.filter((block) => block.length > 0).map((block, number) => block.map(({ text, look, bold }, index) => textParagraph(
        text,
        { after: 0, ...(number > 0 && index === 0 ? { before: 240 } : {}), ...look },
        bold ? { bold } : {},
    )).join('')).join('');
}

const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const namespaces = {
    w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
    r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
    wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
    a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
    pic: 'http://schemas.openxmlformats.org/drawingml/2006/picture',
};

function style(id: string, name: string, paragraphLook: string, runLook: string): string {
    return '<w:style w:type="paragraph" w:styleId="' + id + '"><w:name w:val="' + name + '"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>'
        + '<w:pPr>' + paragraphLook + '</w:pPr><w:rPr>' + runLook + '</w:rPr></w:style>';
}

/** Named styles, so that Word's list of headings works and a person can restyle the whole document at once. */
function styles(doc: Doc): string {
    const compact = doc.layout === 'compact';
    const size = (half: number) => '<w:sz w:val="' + half + '"/><w:szCs w:val="' + half + '"/>';
    const bold = '<w:b/><w:bCs/>';
    const colour = (value: string) => '<w:color w:val="' + value + '"/>';
    const body = size(compact ? 20 : 22);

    return declaration + '<w:styles xmlns:w="' + namespaces.w + '"><w:docDefaults><w:rPrDefault><w:rPr>'
        + '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Nirmala UI"/>' + body + '<w:lang w:val="en-US" w:bidi="bn-BD"/>'
        + '</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="' + (compact ? 240 : 264) + '" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
        + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
        + style('DocumentType', 'Document type', '<w:spacing w:after="40"/>', bold + '<w:caps/>' + colour('334155') + body)
        + style('Title', 'Title', '<w:spacing w:after="40"/>', bold + size(compact ? 40 : 48))
        + style('Subtitle', 'Subtitle', '<w:spacing w:after="60"/>', colour('334155') + size(compact ? 24 : 28))
        + style('Heading1', 'heading 1', '<w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="64748B"/></w:pBdr><w:spacing w:before="240" w:after="100"/><w:outlineLvl w:val="0"/>',
            bold + '<w:caps/>' + (doc.layout === 'modern' ? colour('1E3A8A') : '') + body)
        + style('Heading2', 'heading 2', '<w:keepNext/><w:spacing w:before="100" w:after="20"/><w:outlineLvl w:val="1"/>', bold + body)
        + style('ListBullet', 'List Bullet', '<w:numPr><w:numId w:val="1"/></w:numPr><w:spacing w:after="0"/>', '')
        + '</w:styles>';
}

const numbering = declaration + '<w:numbering xmlns:w="' + namespaces.w + '"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/>'
    + '<w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>';

function relationships(targets: { id: string; type: string; target: string }[]): string {
    return declaration + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + targets.map(({ id, type, target }) => '<Relationship Id="' + id + '" Type="' + namespaces.r + '/' + type + '" Target="' + target + '"/>').join('')
        + '</Relationships>';
}

/** `zip` writes text files only. This adds one binary file, stored as it is, to an archive that `zip` made. */
export function addFile(archive: Uint8Array, name: string, data: Uint8Array): Uint8Array<ArrayBuffer> {
    const end = archive.length - 22;
    const source = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
    const directory = source.getUint32(end + 16, true);
    const path = new TextEncoder().encode(name);

    const header = new Uint8Array(30 + path.length);
    const local = new DataView(header.buffer);
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(12, 0x21, true);
    local.setUint32(14, crc32(data), true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, path.length, true);
    header.set(path, 30);

    const record = new Uint8Array(46 + path.length);
    const central = new DataView(record.buffer);
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    record.set(header.subarray(4, 30), 6);
    central.setUint32(42, directory, true);
    record.set(path, 46);

    const tail = archive.slice(end);
    const tailView = new DataView(tail.buffer);
    const count = tailView.getUint16(10, true) + 1;
    tailView.setUint16(8, count, true);
    tailView.setUint16(10, count, true);
    tailView.setUint32(12, tailView.getUint32(12, true) + record.length, true);
    tailView.setUint32(16, directory + header.length + data.length, true);

    const parts = [archive.subarray(0, directory), header, data, archive.subarray(directory, end), record, tail];
    const output = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
    let at = 0;
    for (const part of parts) {
        output.set(part, at);
        at += part.length;
    }

    return output;
}

export function cvDocx(doc: Doc, photoAlt: string): Uint8Array<ArrayBuffer> {
    const words = docWords[doc.lang];
    const picture = usesPhoto(doc.kind) && doc.person.photo ? readPicture(doc.person.photo) : null;
    const content = isLetter(doc.kind) ? letterBody(doc, words) : resume(doc, words, picture, photoAlt);
    // A body needs a paragraph, and Word wants one after a table that ends it.
    const body = content === '' || content.endsWith('</w:tbl>') ? content + '<w:p/>' : content;
    const office = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
    const part = (name: string, type: string) => '<Override PartName="/word/' + name + '.xml" ContentType="' + office + type + '+xml"/>';

    const archive = zip([
        {
            name: '[Content_Types].xml',
            text: declaration + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
                + (picture ? '<Default Extension="' + picture.type + '" ContentType="image/' + picture.type + '"/>' : '')
                + part('document', 'document.main') + part('styles', 'styles') + part('numbering', 'numbering') + '</Types>',
        },
        { name: '_rels/.rels', text: relationships([{ id: 'rId1', type: 'officeDocument', target: 'word/document.xml' }]) },
        {
            name: 'word/_rels/document.xml.rels',
            text: relationships([
                { id: 'rId1', type: 'styles', target: 'styles.xml' },
                { id: 'rId2', type: 'numbering', target: 'numbering.xml' },
                ...(picture ? [{ id: 'rIdPhoto', type: 'image', target: 'media/photo.' + picture.type }] : []),
            ]),
        },
        { name: 'word/styles.xml', text: styles(doc) },
        { name: 'word/numbering.xml', text: numbering },
        {
            name: 'word/document.xml',
            text: declaration + '<w:document' + Object.entries(namespaces).map(([prefix, uri]) => ' xmlns:' + prefix + '="' + uri + '"').join('') + '><w:body>' + body
                + '<w:sectPr><w:pgSz w:w="' + PAGE.width + '" w:h="' + PAGE.height + '"/><w:pgMar w:top="' + PAGE.margin + '" w:right="' + PAGE.margin + '" w:bottom="' + PAGE.margin + '" w:left="' + PAGE.margin + '" w:header="340" w:footer="340" w:gutter="0"/></w:sectPr>'
                + '</w:body></w:document>',
        },
    ]);

    return picture ? addFile(archive, 'word/media/photo.' + picture.type, picture.bytes) : archive;
}
