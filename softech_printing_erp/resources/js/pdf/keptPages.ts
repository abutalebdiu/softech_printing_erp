/**
 * Copying a page follows every reference it holds. From a kept page they can lead to pages that were left out: a link, a
 * form field with parts on several pages, one list of pictures shared by all pages. Whatever is reached travels inside
 * the downloaded file although no page shows it. So before a file with left-out pages is copied from, every way from a
 * kept page to the rest of the document is cut.
 * This file keeps no value import from another file of the project, so it is tested without a browser.
 */
import type { PDFDict, PDFDocument, PDFObject, PDFPageLeaf, PDFRef } from 'pdf-lib';

/** What a kept page keeps. Anything else, such as an editing program's private copy of the page, is dropped. */
const PAGE_KEYS = ['Type', 'Contents', 'Resources', 'MediaBox', 'CropBox', 'BleedBox', 'TrimBox', 'ArtBox', 'Rotate', 'Group', 'UserUnit', 'Annots'];
const RESOURCE_KINDS = ['XObject', 'Font', 'ExtGState', 'ColorSpace', 'Pattern', 'Shading', 'Properties'];
const FIELD_KEYS = ['FT', 'Ff', 'V', 'DV', 'DA', 'Q', 'T', 'MaxLen', 'Opt'];
const DOCUMENT_TYPES = ['Catalog', 'Pages', 'Outlines', 'StructTreeRoot', 'StructElem'];
/** Where a name ends: white space and the delimiters of PDF. */
const NAME_END = new Set([0, 9, 10, 12, 13, 32, ...Array.from('()<>[]{}/%', (character) => character.charCodeAt(0))]);

/** Every name written in the bytes. A "/" inside a string or a picture counts too, which only keeps more. */
function addNames(bytes: Uint8Array, names: Set<string>): void {
    for (let slash = bytes.indexOf(47); slash >= 0; slash = bytes.indexOf(47, slash + 1)) {
        let name = '';
        for (let at = slash + 1; at < bytes.length && at - slash <= 400 && !NAME_END.has(bytes[at]); at++) name += String.fromCharCode(bytes[at]);
        names.add(name.replace(/#([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))));
    }
}

/** The file read again and cut down to what the kept pages need. Copy only those pages from it: the rest is gone. */
export async function withoutOtherPages(bytes: ArrayBuffer | Uint8Array, kept: number[]): Promise<PDFDocument> {
    const { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFNull, PDFRawStream, PDFRef, PDFStream } = await import('pdf-lib');
    const document = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true });
    const { context } = document;
    // Read once and remembered by pdf-lib, so the kept pages are still found after the page tree is emptied below.
    const pages = document.getPages();
    const keptPages = new Set<PDFDict>(kept.map((index) => pages[index].node));

    const name = (key: string) => PDFName.of(key);
    const at = (owner: PDFDict, key: string) => owner.get(name(key));
    const dict = (value: PDFObject | undefined) => {
        const found = context.lookup(value);

        return found instanceof PDFDict ? found : null;
    };
    const list = (value: PDFObject | undefined) => {
        const found = context.lookup(value);

        return found instanceof PDFArray ? found.asArray() : [];
    };
    const is = (owner: PDFDict, key: string, value: string) => context.lookup(at(owner, key)) === name(value);
    const isOtherPage = (value: PDFObject | undefined) => {
        const found = dict(value);

        return found !== null && is(found, 'Type', 'Page') && !keptPages.has(found);
    };

    for (const page of keptPages as Set<PDFPageLeaf>) {
        for (const key of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) {
            const inherited = page.getInheritableAttribute(name(key));
            if (inherited) page.set(name(key), inherited);
        }
        for (const [key] of page.entries()) {
            if (!PAGE_KEYS.includes(key.decodeText())) page.delete(key);
        }
    }

    // Links that only lead to a left-out page go; the other annotations of the kept pages stay.
    const keptEntries = new Set<PDFObject>();
    const annotations: PDFDict[] = [];
    for (const page of keptPages) {
        const stay = PDFArray.withContext(context);
        for (const entry of list(at(page, 'Annots'))) {
            const annotation = dict(entry);
            if (!annotation) continue;
            const action = dict(at(annotation, 'A'));
            const target = list(at(annotation, 'Dest') ?? (action ? at(action, 'D') : undefined))[0];
            if (is(annotation, 'Subtype', 'Link') && isOtherPage(target)) continue;
            // A structure destination would lead into the tag tree, which holds text of every page.
            action?.delete(name('SD'));
            stay.push(entry);
            keptEntries.add(entry);
            annotations.push(annotation);
        }
        page.set(name('Annots'), stay);
    }

    // A form box takes what it needs from its field, and lets go of the field: its other boxes may be on other pages.
    for (const annotation of annotations) {
        if (!is(annotation, 'Subtype', 'Widget')) continue;
        const seen = new Set<PDFDict>([annotation]);
        for (let field = dict(at(annotation, 'Parent')); field && !seen.has(field); field = dict(at(field, 'Parent'))) {
            seen.add(field);
            for (const key of FIELD_KEYS) {
                const value = at(field, key);
                if (value && !annotation.has(name(key))) annotation.set(name(key), value);
            }
        }
        annotation.delete(name('Parent'));
    }

    const cut = new Set<PDFRef>();
    const cutUnlessKept = (entry: PDFObject) => {
        if (entry instanceof PDFRef && !keptEntries.has(entry)) cut.add(entry);
    };
    const form = dict(at(document.catalog, 'AcroForm'));
    const fields = form ? list(at(form, 'Fields')) : [];
    const walked = new Set<PDFObject>();
    while (fields.length) {
        const entry = fields.pop()!;
        const field = dict(entry);
        if (!field || walked.has(entry)) continue;
        walked.add(entry);
        fields.push(...list(at(field, 'Kids')));
        cutUnlessKept(entry);
    }
    pages.forEach((page) => {
        if (!keptPages.has(page.node)) list(at(page.node, 'Annots')).forEach(cutUnlessKept);
    });
    if (context.trailerInfo.Root instanceof PDFRef) cut.add(context.trailerInfo.Root);
    for (const [ref, object] of context.enumerateIndirectObjects()) {
        if (!(object instanceof PDFDict)) continue;
        if (DOCUMENT_TYPES.some((type) => is(object, 'Type', type)) || (is(object, 'Type', 'Page') && !keptPages.has(object))) cut.add(ref);
    }
    for (const ref of cut) context.assign(ref, PDFNull);

    // What is left to drop are the resources a kept page lists but does not draw with.
    const written = (streams: PDFObject[]) => {
        const names = new Set<string>();
        for (const value of streams) {
            const stream = context.lookup(value);
            if (stream instanceof PDFRawStream) addNames(decodePDFRawStream(stream).decode(), names);
        }

        return names;
    };

    /** The forms, patterns, glyphs and masks behind one resource: each draws with names of its own. */
    const drawings = (kind: string, value: PDFObject | undefined): { owner: PDFDict; streams: PDFObject[] }[] => {
        const found = context.lookup(value);
        if (found instanceof PDFStream) {
            return kind === 'Pattern' || is(found.dict, 'Subtype', 'Form') ? [{ owner: found.dict, streams: [found] }] : [];
        }
        if (!(found instanceof PDFDict)) return [];
        const glyphs = kind === 'Font' ? dict(at(found, 'CharProcs')) : null;
        if (glyphs) return [{ owner: found, streams: glyphs.values() }];
        const mask = kind === 'ExtGState' ? dict(at(found, 'SMask')) : null;

        return mask ? drawings('XObject', at(mask, 'G')) : [];
    };

    const done = new Set<PDFDict>();
    /** Trims the resources a drawing has of its own. False if it has none and draws with those of its user. */
    const trimOwn = (owner: PDFDict, streams: PDFObject[]): boolean => {
        const resources = dict(at(owner, 'Resources'));
        if (!resources) return false;
        if (!done.has(owner)) {
            done.add(owner);
            owner.delete(name('PieceInfo'));
            owner.set(name('Resources'), trimmed(resources, written(streams)));
        }

        return true;
    };

    /** A new list holding only what is named in `used`. The old one may be shared, so it is not changed. */
    function trimmed(resources: PDFDict, used: Set<string>): PDFDict {
        const entries = RESOURCE_KINDS.flatMap((kind) => (dict(at(resources, kind))?.entries() ?? [])
            .map(([key, value]) => ({ kind, key, value })));
        const visited = new Set<PDFDict>();
        // A drawing without resources of its own adds its names to these, which can bring further drawings into use.
        for (let grew = true; grew;) {
            grew = false;
            for (const { kind, key, value } of entries) {
                if (!used.has(key.decodeText())) continue;
                for (const { owner, streams } of drawings(kind, value)) {
                    if (visited.has(owner)) continue;
                    visited.add(owner);
                    if (trimOwn(owner, streams)) continue;
                    for (const borrowed of written(streams)) used.add(borrowed);
                    grew = true;
                }
            }
        }

        const result = context.obj({});
        const procedures = at(resources, 'ProcSet');
        if (procedures) result.set(name('ProcSet'), procedures);
        for (const { kind, key, value } of entries) {
            // The Default colour spaces are used without being named.
            if (!used.has(key.decodeText()) && !(kind === 'ColorSpace' && key.decodeText().startsWith('Default'))) continue;
            let group = dict(at(result, kind));
            if (!group) {
                group = context.obj({});
                result.set(name(kind), group);
            }
            group.set(key, value);
        }

        return result;
    }

    for (const page of keptPages) {
        const resources = dict(at(page, 'Resources'));
        if (!resources) continue;
        const contents = context.lookup(at(page, 'Contents'));
        page.set(name('Resources'), trimmed(resources, written(contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : [])));
    }
    for (const annotation of annotations) {
        for (const state of dict(at(annotation, 'AP'))?.values() ?? []) {
            const found = context.lookup(state);
            for (const value of found instanceof PDFDict ? found.values() : [found]) {
                const appearance = context.lookup(value);
                if (appearance instanceof PDFStream) trimOwn(appearance.dict, [appearance]);
            }
        }
    }

    return document;
}
