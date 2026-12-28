/**
 * The arithmetic of background removal: it turns a segmentation model's "this is background" confidence into the
 * transparency of each photo pixel. No browser or model code here.
 */
const solidFrom = 0.75;
const clearBelow = 0.25;
const leastFaceShare = 0.005;

/** `base` is the address of public/segmentation as the server sees it, so a site in a subdirectory works. */
export function segmentationPaths(base: string) {
    const root = base.replace(/\/+$/, '');

    return { wasmPath: root + '/engine', modelPath: root + '/model/selfie_multiclass_256x256.tflite' };
}

/** The photo's size scaled down, if needed, so its longer side is at most `longest`. */
export function fitWithin(size: { width: number; height: number }, longest: number): { width: number; height: number } {
    const scale = Math.min(1, longest / Math.max(size.width, size.height));

    return { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) };
}

/**
 * Whether the model saw a face. Its background mask alone is not enough: it can take a plain coloured picture for hair,
 * or take away the face of someone it does not recognise.
 */
export function hasFace(faceSkin: Float32Array): boolean {
    let pixels = 0;
    for (const confidence of faceSkin) {
        if (confidence > 0.5) pixels++;
    }

    return pixels > faceSkin.length * leastFaceShare;
}

/** Opacity for a pixel the model gives this chance of being the person: firm inside and outside, soft between. */
export function edgeAlpha(person: number): number {
    const t = Math.min(1, Math.max(0, (person - clearBelow) / (solidFrom - clearBelow)));

    return t * t * (3 - 2 * t);
}

/**
 * Makes the background of RGBA pixels transparent. The mask may be smaller than the photo; it is read with bilinear
 * interpolation so the edge stays smooth.
 */
export function applyPersonMask(
    rgba: Uint8ClampedArray, width: number, height: number,
    background: Float32Array, maskWidth: number, maskHeight: number,
): void {
    if (maskWidth < 1 || maskHeight < 1 || background.length < maskWidth * maskHeight) throw new Error('mask');
    const clamp = (value: number, limit: number) => Math.min(limit - 1, Math.max(0, value));
    for (let y = 0; y < height; y++) {
        const sourceY = clamp((y + 0.5) * maskHeight / height - 0.5, maskHeight);
        const top = Math.floor(sourceY);
        const bottom = Math.min(maskHeight - 1, top + 1);
        const down = sourceY - top;
        for (let x = 0; x < width; x++) {
            const sourceX = clamp((x + 0.5) * maskWidth / width - 0.5, maskWidth);
            const left = Math.floor(sourceX);
            const right = Math.min(maskWidth - 1, left + 1);
            const across = sourceX - left;
            const upper = background[top * maskWidth + left] * (1 - across) + background[top * maskWidth + right] * across;
            const lower = background[bottom * maskWidth + left] * (1 - across) + background[bottom * maskWidth + right] * across;
            const alpha = edgeAlpha(1 - (upper * (1 - down) + lower * down));
            const at = (y * width + x) * 4 + 3;
            rgba[at] = Math.round(rgba[at] * alpha);
        }
    }
}
