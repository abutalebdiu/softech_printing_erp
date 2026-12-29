export type LocalImageErrorCode = 'badType' | 'tooLarge' | 'invalidImage';

export class LocalImageError extends Error {
    constructor(public readonly code: LocalImageErrorCode) {
        super(code);
    }
}

/** The largest picture taken: a phone's 64-megapixel mode is just under it. */
const PIXEL_LIMIT = 65_000_000;
const SIDE_LIMIT = 12_000;
/** The tools work on no more than this; a larger picture is made smaller before any of them sees it. */
const WORKING_PIXELS = 32_000_000;

export async function decodeLocalImage(input: File | HTMLCanvasElement): Promise<ImageBitmap> {
    if (input instanceof File) {
        if (input.size > 20 * 1024 * 1024) throw new LocalImageError('tooLarge');
        const bytes = new Uint8Array(await input.slice(0, 12).arrayBuffer());
        const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
        const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte);
        const webp = String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF'
            && String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP';
        if (!jpeg && !png && !webp) throw new LocalImageError('badType');
    }

    const bitmap = await createImageBitmap(input, { imageOrientation: 'from-image' });
    const pixels = bitmap.width * bitmap.height;
    if (pixels > PIXEL_LIMIT || Math.max(bitmap.width, bitmap.height) > SIDE_LIMIT) {
        bitmap.close();
        throw new LocalImageError('tooLarge');
    }
    if (pixels <= WORKING_PIXELS) return bitmap;

    const scale = Math.sqrt(WORKING_PIXELS / pixels);
    try {
        return await createImageBitmap(bitmap, { resizeWidth: Math.floor(bitmap.width * scale), resizeHeight: Math.floor(bitmap.height * scale), resizeQuality: 'high' });
    } finally {
        bitmap.close();
    }
}
