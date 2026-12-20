export type LocalImageErrorCode = 'badType' | 'tooLarge' | 'invalidImage';

export class LocalImageError extends Error {
    constructor(public readonly code: LocalImageErrorCode) {
        super(code);
    }
}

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
    if (bitmap.width * bitmap.height > 32_000_000 || Math.max(bitmap.width, bitmap.height) > 12_000) {
        bitmap.close();
        throw new LocalImageError('tooLarge');
    }

    return bitmap;
}
