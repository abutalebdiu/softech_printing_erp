import { validCorners, type Quad } from './layout';

const sampleEdge = 360;
const minimumArea = 0.18;
const minimumFill = 0.82;
const plainSurfaceShare = 0.8;
const surfaceSpread = 45;
const maximumRingShare = 0.3;

type Mask = { data: Uint8Array; width: number; height: number };

/** Box-samples the image down to at most `sampleEdge` pixels on the long side. */
function downsample(image: ImageData): { rgb: Uint8Array; width: number; height: number } {
    const scale = Math.min(1, sampleEdge / Math.max(image.width, image.height));
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const rgb = new Uint8Array(width * height * 3);
    const stepX = image.width / width;
    const stepY = image.height / height;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const sums = [0, 0, 0];
            let count = 0;
            const fromX = Math.floor(x * stepX);
            const fromY = Math.floor(y * stepY);
            const toX = Math.max(fromX + 1, Math.floor((x + 1) * stepX));
            const toY = Math.max(fromY + 1, Math.floor((y + 1) * stepY));
            for (let sy = fromY; sy < toY; sy++) {
                for (let sx = fromX; sx < toX; sx++) {
                    const at = (sy * image.width + sx) * 4;
                    sums[0] += image.data[at];
                    sums[1] += image.data[at + 1];
                    sums[2] += image.data[at + 2];
                    count++;
                }
            }
            const target = (y * width + x) * 3;
            rgb[target] = sums[0] / count;
            rgb[target + 1] = sums[1] / count;
            rgb[target + 2] = sums[2] / count;
        }
    }

    return { rgb, width, height };
}

function median(values: number[]): number {
    const sorted = [...values].sort((a, b) => a - b);

    return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** Otsu's threshold over a 0..255 histogram. */
function otsu(histogram: number[], total: number): number {
    let sum = 0;
    for (let level = 0; level < 256; level++) sum += level * histogram[level];
    let backgroundSum = 0;
    let backgroundWeight = 0;
    let best = 0;
    let bestVariance = -1;
    for (let level = 0; level < 256; level++) {
        backgroundWeight += histogram[level];
        if (backgroundWeight === 0) continue;
        const foregroundWeight = total - backgroundWeight;
        if (foregroundWeight === 0) break;
        backgroundSum += level * histogram[level];
        const difference = backgroundSum / backgroundWeight - (sum - backgroundSum) / foregroundWeight;
        const variance = backgroundWeight * foregroundWeight * difference * difference;
        if (variance > bestVariance) {
            bestVariance = variance;
            best = level;
        }
    }

    return best;
}

function morph(mask: Mask, grow: boolean): Mask {
    const { width, height, data } = mask;
    const output = new Uint8Array(data.length);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            let hit = grow ? 0 : 1;
            for (let dy = -1; dy <= 1 && (grow ? hit === 0 : hit === 1); dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    const nx = x + dx;
                    const ny = y + dy;
                    const value = nx < 0 || ny < 0 || nx >= width || ny >= height ? 0 : data[ny * width + nx];
                    if (grow ? value === 1 : value === 0) {
                        hit = grow ? 1 : 0;
                        break;
                    }
                }
            }
            output[y * width + x] = hit;
        }
    }

    return { data: output, width, height };
}

/** Pixel indexes of the largest 4-connected area of ones. */
function largestArea(mask: Mask): number[] {
    const { width, height, data } = mask;
    const seen = new Uint8Array(data.length);
    let best: number[] = [];
    for (let start = 0; start < data.length; start++) {
        if (data[start] === 0 || seen[start] === 1) continue;
        const area = [start];
        seen[start] = 1;
        for (let head = 0; head < area.length; head++) {
            const index = area[head];
            const x = index % width;
            const neighbours = [x > 0 ? index - 1 : -1, x < width - 1 ? index + 1 : -1, index >= width ? index - width : -1, index < data.length - width ? index + width : -1];
            for (const next of neighbours) {
                if (next >= 0 && data[next] === 1 && seen[next] === 0) {
                    seen[next] = 1;
                    area.push(next);
                }
            }
        }
        if (area.length > best.length) best = area;
    }

    return best;
}

const polygonArea = (points: { x: number; y: number }[]) => Math.abs(points.reduce((sum, point, index) => {
    const next = points[(index + 1) % points.length];

    return sum + point.x * next.y - next.x * point.y;
}, 0)) / 2;

/**
 * Finds the four corners of a card or paper photographed on a contrasting surface, without a model.
 * The surface colour comes from the photo's border, the card is the largest area that differs from it,
 * and its corners are the extreme points along the two diagonals. Returns null when no card-like
 * shape is found, so the caller falls back to placing the corners by hand.
 */
export function detectCardCorners(image: ImageData, landscape = true): Quad | null {
    const { rgb, width, height } = downsample(image);
    if (width < 16 || height < 16) return null;

    const ring = Math.max(2, Math.round(Math.min(width, height) * 0.03));
    const channels: number[][] = [[], [], []];
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (x >= ring && x < width - ring && y >= ring && y < height - ring) continue;
            const at = (y * width + x) * 3;
            for (let channel = 0; channel < 3; channel++) channels[channel].push(rgb[at + channel]);
        }
    }
    const surface = channels.map(median);
    const ringSize = channels[0].length;
    let plainRing = 0;
    for (let at = 0; at < ringSize; at++) {
        const dr = channels[0][at] - surface[0];
        const dg = channels[1][at] - surface[1];
        const db = channels[2][at] - surface[2];
        if (dr * dr + dg * dg + db * db <= surfaceSpread * surfaceSpread) plainRing++;
    }
    // A card on a surface: the border must be one even colour. Otherwise the card fills the frame or the surface is busy.
    if (plainRing < ringSize * plainSurfaceShare) return null;

    const distances = new Uint8Array(width * height);
    const histogram = new Array<number>(256).fill(0);
    for (let index = 0; index < width * height; index++) {
        const dr = rgb[index * 3] - surface[0];
        const dg = rgb[index * 3 + 1] - surface[1];
        const db = rgb[index * 3 + 2] - surface[2];
        const distance = Math.min(255, Math.round(Math.sqrt(dr * dr + dg * dg + db * db) * 0.75));
        distances[index] = distance;
        histogram[distance]++;
    }
    const threshold = Math.max(24, otsu(histogram, width * height));
    let mask: Mask = { data: distances.map((value) => value > threshold ? 1 : 0), width, height };
    mask = morph(morph(mask, true), false);

    const area = largestArea(mask);
    if (area.length < width * height * minimumArea) return null;

    const inArea = new Uint8Array(width * height);
    for (const index of area) inArea[index] = 1;
    let ringInArea = 0;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if ((x < ring || x >= width - ring || y < ring || y >= height - ring) && inArea[y * width + x] === 1) ringInArea++;
        }
    }
    if (ringInArea > ringSize * maximumRingShare) return null;

    const corners = [Infinity, -Infinity, -Infinity, Infinity].map(() => ({ x: 0, y: 0 }));
    const scores = [Infinity, -Infinity, -Infinity, Infinity];
    for (const index of area) {
        const x = index % width;
        const y = Math.floor(index / width);
        const measures = [x + y, x - y, x + y, x - y];
        for (let corner = 0; corner < 4; corner++) {
            const better = corner === 0 || corner === 3 ? measures[corner] < scores[corner] : measures[corner] > scores[corner];
            if (better) {
                scores[corner] = measures[corner];
                corners[corner] = { x, y };
            }
        }
    }
    // Order: top-left (min x+y), top-right (max x-y), bottom-right (max x+y), bottom-left (min x-y).
    let quad: Quad = [corners[0], corners[1], corners[2], corners[3]].map(({ x, y }) => ({ x: (x + 0.5) / width, y: (y + 0.5) / height })) as Quad;
    const pixelQuad = quad.map(({ x, y }) => ({ x: x * width, y: y * height }));
    if (polygonArea(pixelQuad) < width * height * minimumArea || area.length / polygonArea(pixelQuad) < minimumFill) return null;

    const top = Math.hypot(pixelQuad[1].x - pixelQuad[0].x, pixelQuad[1].y - pixelQuad[0].y);
    const right = Math.hypot(pixelQuad[2].x - pixelQuad[1].x, pixelQuad[2].y - pixelQuad[1].y);
    if ((top >= right) !== landscape) quad = [quad[1], quad[2], quad[3], quad[0]];

    return validCorners(quad) ? quad : null;
}
