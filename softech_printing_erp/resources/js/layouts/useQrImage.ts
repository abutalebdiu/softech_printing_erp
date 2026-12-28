import { useEffect, useState } from 'react';
import { renderCode } from '../codes/render';

/** A QR picture of a link, drawn in the browser; null until it is ready, or when it cannot be drawn. */
export default function useQrImage(text: string) {
    const [url, setUrl] = useState<string | null>(null);

    useEffect(() => {
        let made: string | null = null;
        let cancelled = false;
        renderCode('qr', text).then((blob) => {
            if (!cancelled) {
                made = URL.createObjectURL(blob);
                setUrl(made);
            }
        }).catch(() => setUrl(null));
        return () => {
            cancelled = true;
            if (made) URL.revokeObjectURL(made);
        };
    }, [text]);

    return url;
}
