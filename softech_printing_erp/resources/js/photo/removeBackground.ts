/**
 * Cuts the person out of a photo with MediaPipe's segmenter, entirely in the browser. The library, its WebAssembly and
 * the model come from this site (public/segmentation) and are fetched only when a person asks for the removal.
 */
import type { ImageSegmenter } from '@mediapipe/tasks-vision';
import { findHeads, rotateMask, type Heads } from './framing';
import { applyPersonMask, fitWithin, hasFace, segmentationPaths } from './mask';

const longestCutout = 4096;
const longestInput = 1024;

let loading: Promise<ImageSegmenter> | null = null;

function loadSegmenter(base: string): Promise<ImageSegmenter> {
    loading ??= (async () => {
        const { FilesetResolver, ImageSegmenter } = await import('@mediapipe/tasks-vision');
        const { wasmPath, modelPath } = segmentationPaths(base);

        return ImageSegmenter.createFromOptions(await FilesetResolver.forVisionTasks(wasmPath), {
            baseOptions: { modelAssetPath: modelPath, delegate: 'CPU' },
            runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false,
        });
    })().catch((failure: unknown) => {
        loading = null;
        throw failure;
    });

    return loading;
}

function draw(source: ImageBitmap, longest: number, rotation = 0) {
    const size = fitWithin(source, longest);
    const sideways = rotation % 180 !== 0;
    const canvas = document.createElement('canvas');
    canvas.width = sideways ? size.height : size.width;
    canvas.height = sideways ? size.width : size.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('canvas');
    context.imageSmoothingQuality = 'high';
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(rotation * Math.PI / 180);
    context.drawImage(source, -size.width / 2, -size.height / 2, size.width, size.height);

    return { canvas, context };
}

/** Where the head is in an upright photo, for framing it; null when no face is found. The background is left alone. */
export async function findPerson(source: ImageBitmap, base: string): Promise<Heads | null> {
    const segmenter = await loadSegmenter(base);
    await new Promise((resolve) => setTimeout(resolve, 50));
    const result = segmenter.segment(draw(source, longestInput).canvas);
    try {
        const background = result.confidenceMasks?.[0];
        const faceSkin = result.confidenceMasks?.[3];
        if (!background || !faceSkin) throw new Error('mask');
        const face = faceSkin.getAsFloat32Array();

        return hasFace(face) ? findHeads(background.getAsFloat32Array(), face, background.width, background.height) : null;
    } finally {
        result.close();
    }
}

/** The photo with a transparent background, and where the head is in the photo as turned by `rotation`. */
export type Cutout = { bitmap: ImageBitmap; rotation: number; heads: Heads | null };

/** Null when no face is found. `rotation` is how the photo is turned on screen, so the model sees it upright. */
export async function cutOutPerson(source: ImageBitmap, base: string, rotation: number): Promise<Cutout | null> {
    const segmenter = await loadSegmenter(base);
    // Segmentation holds the page for a moment; let the progress message appear first.
    await new Promise((resolve) => setTimeout(resolve, 50));

    // Read both copies before the next await: choosing another photo closes the source.
    const input = draw(source, longestInput, rotation).canvas;
    const full = draw(source, longestCutout);
    const result = segmenter.segment(input);
    try {
        // The multiclass model's masks are: background, hair, body skin, face skin, clothes, others.
        const background = result.confidenceMasks?.[0];
        const faceSkin = result.confidenceMasks?.[3];
        if (!background || !faceSkin) throw new Error('mask');
        const { width, height } = background;
        const behind = background.getAsFloat32Array();
        const face = faceSkin.getAsFloat32Array();
        if (!hasFace(face)) return null;
        const heads = findHeads(behind, face, width, height);
        const upright = rotateMask(behind, width, height, -rotation);
        const pixels = full.context.getImageData(0, 0, full.canvas.width, full.canvas.height);
        applyPersonMask(pixels.data, pixels.width, pixels.height, upright.data, upright.width, upright.height);

        return { bitmap: await createImageBitmap(pixels), rotation, heads };
    } finally {
        result.close();
    }
}
