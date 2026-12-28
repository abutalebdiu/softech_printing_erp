/**
 * The files PDF.js needs to draw some PDFs: the standard fonts a file may rely on without holding them, the character
 * maps of Chinese, Japanese and Korean text, and the decoders for two picture formats that scanners use. They come from
 * the installed package, are served from this site with the built files, and each is fetched only when a PDF needs it.
 */
const files = import.meta.glob([
    '/node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}',
    '/node_modules/pdfjs-dist/cmaps/*.bcmap',
    '/node_modules/pdfjs-dist/wasm/{jbig2,openjpeg}.wasm',
    // Their licences are published beside them.
    '/node_modules/pdfjs-dist/{standard_fonts,cmaps,wasm}/LICENSE*',
], { query: '?url&no-inline', import: 'default', eager: true }) as Record<string, string>;

const urls = new Map(Object.entries(files).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1), url]));

/** Given to PDF.js as its `BinaryDataFactory`: it asks for a file by name, and the name is looked up here. */
export class BundledPdfData {
    async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
        const url = urls.get(filename);
        if (!url) throw new Error('missing ' + filename);
        const response = await fetch(url);
        if (!response.ok) throw new Error('unavailable ' + filename);

        return new Uint8Array(await response.arrayBuffer());
    }
}
