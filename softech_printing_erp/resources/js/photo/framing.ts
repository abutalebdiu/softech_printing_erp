/**
 * One-click passport framing: finds the head in the segmentation masks and works out the zoom and movement that put it
 * at the right place for a photo size. No browser or model code here.
 */
type Size = { width: number; height: number };

/** All three are shares of the photo: the top of the hair and the chin from its top, the centre from its left. */
export type Head = { top: number; chin: number; centre: number };
export type Heads = { head: Head; faces: number };
export type FrameProblem = 'frameCutTop' | 'frameTight' | 'frameFar' | 'frameRoom';
export type Framing = { zoom: number; panX: number; panY: number; headMm: number; topMm: number; problems: FrameProblem[] };

const leastFaceShare = 0.005;
const otherFaceShare = 0.2;
const headSide = 0.35;
export const zoomLimits = { min: 100, max: 350 };

/**
 * Head height (top of hair to chin) and the space above it, in millimetres. 35 × 45 follows the usual ICAO-style
 * figures (head 32–36 mm, 3–5 mm above); the others are sensible proportions, not an office's confirmed rule.
 */
const guides: Record<string, { head: number; above: number }> = {
    '35x45': { head: 34, above: 4 },
    '2x2': { head: 31, above: 6 },
    '30x40': { head: 29, above: 3.5 },
    '45x55': { head: 39, above: 5 },
    '35x50': { head: 34, above: 5 },
    // A looser crop with the shoulders, so there is room to trim. No office figure is published for it.
    '3r': { head: 80, above: 14 },
};

export function headGuide(size: string, photo: Size): { head: number; above: number } {
    return guides[size] ?? { head: Math.min(photo.height * 0.73, photo.width * 1.1), above: photo.height * 0.09 };
}

/** Turns a mask clockwise by quarter turns, the same way the canvas turns a photo. */
export function rotateMask(mask: Float32Array, width: number, height: number, degrees: number) {
    let data = mask;
    let size = { width, height };
    for (let turn = ((degrees / 90) % 4 + 4) % 4; turn > 0; turn--) {
        const turned = new Float32Array(data.length);
        for (let y = 0; y < size.height; y++) {
            for (let x = 0; x < size.width; x++) {
                turned[x * size.height + size.height - 1 - y] = data[y * size.width + x];
            }
        }
        data = turned;
        size = { width: size.height, height: size.width };
    }

    return { data, ...size };
}

type Blob = { pixels: number[]; left: number; right: number; top: number; bottom: number };

/** Every connected patch of pixels that pass, reached from each start in turn. */
function patches(starts: Iterable<number>, passes: (index: number) => boolean, width: number, total: number): Blob[] {
    const seen = new Uint8Array(total);
    const found: Blob[] = [];
    for (const start of starts) {
        if (seen[start] || !passes(start)) continue;
        seen[start] = 1;
        const blob: Blob = { pixels: [start], left: width, right: 0, top: total, bottom: 0 };
        for (let read = 0; read < blob.pixels.length; read++) {
            const index = blob.pixels[read];
            const x = index % width;
            const y = (index - x) / width;
            blob.left = Math.min(blob.left, x);
            blob.right = Math.max(blob.right, x);
            blob.top = Math.min(blob.top, y);
            blob.bottom = Math.max(blob.bottom, y);
            for (const next of [x > 0 ? index - 1 : -1, x < width - 1 ? index + 1 : -1, index - width, index + width]) {
                if (next >= 0 && next < total && !seen[next] && passes(next)) {
                    seen[next] = 1;
                    blob.pixels.push(next);
                }
            }
        }
        found.push(blob);
    }

    return found;
}

/** Glasses or a fringe can split one face's skin: patches that sit above one another belong together. */
function joinParts(blobs: Blob[]): Blob[] {
    const joined: Blob[] = [];
    for (const blob of [...blobs].sort((a, b) => b.pixels.length - a.pixels.length)) {
        const face = joined.find((other) => {
            const across = Math.min(blob.right, other.right) - Math.max(blob.left, other.left) + 1;
            const gap = Math.max(blob.top, other.top) - Math.min(blob.bottom, other.bottom);

            return across > 0.5 * Math.min(blob.right - blob.left + 1, other.right - other.left + 1)
                && gap < 0.4 * (other.right - other.left + 1);
        });
        if (!face) {
            joined.push({ ...blob, pixels: [...blob.pixels] });
            continue;
        }
        for (const index of blob.pixels) face.pixels.push(index);
        face.left = Math.min(face.left, blob.left);
        face.right = Math.max(face.right, blob.right);
        face.top = Math.min(face.top, blob.top);
        face.bottom = Math.max(face.bottom, blob.bottom);
    }

    return joined;
}

/**
 * The head of the largest face, and how many faces there are. The chin is the bottom of the face skin (the neck is
 * body skin to the model); the top is the highest part of the person above that face, so hair, a cap or a scarf count.
 */
export function findHeads(background: Float32Array, faceSkin: Float32Array, width: number, height: number): Heads | null {
    const total = width * height;
    const isFace = (index: number) => faceSkin[index] > 0.5;
    const everywhere = Array.from({ length: total }, (_, index) => index);
    const faces = joinParts(patches(everywhere, isFace, width, total))
        .filter((face) => face.pixels.length > total * leastFaceShare)
        .sort((a, b) => b.pixels.length - a.pixels.length);
    const face = faces[0];
    if (!face) return null;

    const side = (face.right - face.left + 1) * headSide;
    const inHead = (index: number) => {
        const x = index % width;

        return background[index] < 0.5 && (index - x) / width <= face.bottom && x >= face.left - side && x <= face.right + side;
    };
    const top = patches(face.pixels, inHead, width, total).reduce((least, blob) => Math.min(least, blob.top), face.top);

    return {
        head: { top: top / height, chin: (face.bottom + 1) / height, centre: (face.left + face.right + 1) / 2 / width },
        faces: faces.filter((other) => other.pixels.length >= face.pixels.length * otherFaceShare).length,
    };
}

/**
 * The zoom and movement (the same numbers as the sliders) that frame the head. The photo is never made smaller than
 * the frame, so no empty strip appears; when that stops the guide from being met, the problem is named instead.
 * `source` is the photo as turned on screen.
 */
export function frameHead(source: Size, head: Head, photo: Size, guide: { head: number; above: number }): Framing {
    const cover = Math.max(photo.width / source.width, photo.height / source.height);
    const headPixels = (head.chin - head.top) * source.height;
    const zoom = Math.round(Math.min(zoomLimits.max, Math.max(zoomLimits.min, guide.head / headPixels / cover * 100)));
    const scale = cover * zoom / 100;
    const headMm = headPixels * scale;
    const maxX = Math.max(0, (source.width * scale - photo.width) / 2);
    const maxY = Math.max(0, (source.height * scale - photo.height) / 2);
    // A head that cannot be shrunk enough gets what space is left, shared so that more stays below the chin.
    const above = Math.min(guide.above, Math.max(0, (photo.height - headMm) * 0.4));
    const pan = (wanted: number, max: number) => max > 0.001 ? Math.round(Math.min(100, Math.max(-100, wanted / max * 100))) : 0;
    const offCentre = (head.centre - 0.5) * source.width * scale;
    const fromMiddle = (head.top - 0.5) * source.height * scale;
    const panX = pan(-offCentre, maxX);
    const panY = pan(above - photo.height / 2 - fromMiddle, maxY);
    const topMm = photo.height / 2 + maxY * panY / 100 + fromMiddle;

    const problems: FrameProblem[] = [];
    if (head.top < 0.005) problems.push('frameCutTop');
    if (headMm > guide.head * 1.06) problems.push('frameTight');
    if (headMm < guide.head * 0.94) problems.push('frameFar');
    if (Math.abs(topMm - above) > 1 || Math.abs(offCentre + maxX * panX / 100) > 1.5) problems.push('frameRoom');

    return { zoom, panX, panY, headMm, topMm, problems };
}
