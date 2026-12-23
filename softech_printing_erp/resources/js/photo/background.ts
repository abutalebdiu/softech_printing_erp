export type BackgroundResult = { coverage: number; plain: boolean };

const cornerShare = 0.05;
const minimumCornerMatches = 3;

type Rgb = [number, number, number];

function median(values: number[]): number {
    const sorted = [...values].sort((a, b) => a - b);

    return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function hexToRgb(hex: string): Rgb {
    const value = Number.parseInt(hex.replace('#', ''), 16);

    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** Separable box blur of a 0..1 mask. Edges extend with the nearest value. */
function blur(mask: Float32Array, width: number, height: number, radius: number): Float32Array {
    if (radius < 1) return mask;
    const pass = (input: Float32Array, step: number, length: number, lines: number, lineStep: number) => {
        const output = new Float32Array(input.length);
        const span = radius * 2 + 1;
        for (let line = 0; line < lines; line++) {
            const base = line * lineStep;
            let sum = 0;
            for (let offset = -radius; offset <= radius; offset++) {
                sum += input[base + Math.min(length - 1, Math.max(0, offset)) * step];
            }
            for (let index = 0; index < length; index++) {
                output[base + index * step] = sum / span;
                sum += input[base + Math.min(length - 1, index + radius + 1) * step]
                    - input[base + Math.max(0, index - radius) * step];
            }
        }

        return output;
    };

    return pass(pass(mask, 1, width, height, width), width, height, width, 1);
}

/**
 * Replaces a plain background without any model: the colour is read from the four corners and the
 * matching area that is connected to the photo's border is repainted. Colours that match but are
 * enclosed by the person stay untouched. Transparent pixels count as background.
 */
export function replacePlainBackground(
    ctx: CanvasRenderingContext2D, width: number, height: number, color: string, tolerance: number,
): BackgroundResult {
    const image = ctx.getImageData(0, 0, width, height);
    const data = image.data;
    const patch = Math.max(2, Math.round(Math.min(width, height) * cornerShare));
    const corners = [[0, 0], [width - patch, 0], [0, height - patch], [width - patch, height - patch]];
    const channels: [number[], number[], number[]] = [[], [], []];
    const cornerMeans: Rgb[] = [];

    for (const [left, top] of corners) {
        const sum = [0, 0, 0];
        let count = 0;
        for (let y = top; y < top + patch; y++) {
            for (let x = left; x < left + patch; x++) {
                const at = (y * width + x) * 4;
                if (data[at + 3] < 128) continue;
                for (let channel = 0; channel < 3; channel++) {
                    channels[channel].push(data[at + channel]);
                    sum[channel] += data[at + channel];
                }
                count++;
            }
        }
        if (count > 0) cornerMeans.push([sum[0] / count, sum[1] / count, sum[2] / count]);
    }

    const limit = tolerance * tolerance;
    const distance = (at: number, seed: Rgb) => {
        const dr = data[at] - seed[0];
        const dg = data[at + 1] - seed[1];
        const db = data[at + 2] - seed[2];

        return dr * dr + dg * dg + db * db;
    };
    const seed: Rgb = channels[0].length ? [median(channels[0]), median(channels[1]), median(channels[2])] : [255, 255, 255];
    const agreeing = cornerMeans.filter((mean) => (mean[0] - seed[0]) ** 2 + (mean[1] - seed[1]) ** 2 + (mean[2] - seed[2]) ** 2 <= limit).length;
    const plain = cornerMeans.length > 0 && agreeing >= Math.min(minimumCornerMatches, cornerMeans.length);
    const matches = (index: number) => data[index * 4 + 3] < 128 || distance(index * 4, seed) <= limit;

    const total = width * height;
    const reached = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;
    const push = (index: number) => {
        if (reached[index] === 0 && matches(index)) {
            reached[index] = 1;
            queue[tail++] = index;
        }
    };
    for (let x = 0; x < width; x++) {
        push(x);
        push((height - 1) * width + x);
    }
    for (let y = 0; y < height; y++) {
        push(y * width);
        push(y * width + width - 1);
    }
    while (head < tail) {
        const index = queue[head++];
        const x = index % width;
        if (x > 0) push(index - 1);
        if (x < width - 1) push(index + 1);
        if (index >= width) push(index - width);
        if (index < total - width) push(index + width);
    }

    const coverage = tail / total;
    if (tail === 0) return { coverage, plain };

    // Grow the area by one pixel so edge pixels that mix background and person are repainted, then soften it.
    const grown = new Float32Array(total);
    for (let index = 0; index < total; index++) {
        if (reached[index] === 0) continue;
        const x = index % width;
        grown[index] = 1;
        if (x > 0) grown[index - 1] = 1;
        if (x < width - 1) grown[index + 1] = 1;
        if (index >= width) grown[index - width] = 1;
        if (index < total - width) grown[index + width] = 1;
    }
    const soft = blur(grown, width, height, Math.max(1, Math.round(Math.min(width, height) / 250)));
    const target = hexToRgb(color);
    for (let index = 0; index < total; index++) {
        const alpha = soft[index];
        if (alpha <= 0) continue;
        const at = index * 4;
        for (let channel = 0; channel < 3; channel++) {
            data[at + channel] = Math.round(data[at + channel] * (1 - alpha) + target[channel] * alpha);
        }
        data[at + 3] = Math.round(data[at + 3] * (1 - alpha) + 255 * alpha);
    }
    ctx.putImageData(image, 0, 0);

    return { coverage, plain };
}
