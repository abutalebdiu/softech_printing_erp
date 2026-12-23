import { decodeLocalImage, LocalImageError } from '../photo/localImage';
import { LIMITS } from './model';

export type PhotoResult = { ok: true; photo: string } | { ok: false; reason: 'badType' | 'tooLarge' | 'invalidImage' };

const WIDTH = 300;
const HEIGHT = 400;

/** A picture for the CV: cropped to a 3 by 4 portrait from the middle and made small, so a saved file stays small. It never leaves the browser. */
export async function preparePhoto(file: File): Promise<PhotoResult> {
    try {
        const bitmap = await decodeLocalImage(file);
        const canvas = document.createElement('canvas');
        canvas.width = WIDTH;
        canvas.height = HEIGHT;
        const context = canvas.getContext('2d');
        if (!context) {
            bitmap.close();

            return { ok: false, reason: 'invalidImage' };
        }
        const ratio = WIDTH / HEIGHT;
        const cropWidth = Math.min(bitmap.width, bitmap.height * ratio);
        const cropHeight = cropWidth / ratio;
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, WIDTH, HEIGHT);
        context.drawImage(bitmap, (bitmap.width - cropWidth) / 2, (bitmap.height - cropHeight) / 2, cropWidth, cropHeight, 0, 0, WIDTH, HEIGHT);
        bitmap.close();

        for (const quality of [0.88, 0.7, 0.5]) {
            const photo = canvas.toDataURL('image/jpeg', quality);
            if (photo.length <= LIMITS.photo) return { ok: true, photo };
        }

        return { ok: false, reason: 'tooLarge' };
    } catch (error) {
        return { ok: false, reason: error instanceof LocalImageError ? error.code : 'invalidImage' };
    }
}
