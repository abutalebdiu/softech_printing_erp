import type { Paragraph } from '../pdf/textLayout';

/**
 * The text of the scanned pages as the paragraphs of a Word file (FR 05-12). Every line of a page's text box is a paragraph of
 * its own, empty ones too, so that the file reads as the box does. Each page starts on a new one; pages without text are left out.
 */
export function scanParagraphs(texts: string[]): Paragraph[][] {
    return texts.map((text) => text.trim()).filter(Boolean).map((text) => text.split(/\r?\n/).map((line) => ({
        size: 11,
        cells: line.split('\t').map((part) => ({ text: part, offset: 0 })),
    })));
}
