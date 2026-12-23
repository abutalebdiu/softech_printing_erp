import { useEffect, useRef, useState } from 'react';
import { LocalImageError, type LocalImageErrorCode } from '../photo/localImage';
import { detectCardCorners } from './detect';
import { cardCorners } from './layout';
import { loadCard, releaseCard, type CardEdits, type CardImage } from './raster';

const initialEdits: CardEdits = { corners: cardCorners, rotation: 0, masks: [] };

export function useCardSide() {
    const current = useRef<CardImage | null>(null);
    const revision = useRef(0);
    const [image, setImage] = useState<CardImage | null>(null);
    const [edits, setEdits] = useState<CardEdits>(initialEdits);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<LocalImageErrorCode | null>(null);
    const [detected, setDetected] = useState<'found' | 'missing' | null>(null);

    function release() {
        revision.current++;
        releaseCard(current.current);
        current.current = null;
    }

    function clear() {
        release();
        setImage(null);
        setEdits(initialEdits);
        setLoading(false);
        setError(null);
        setDetected(null);
    }

    useEffect(() => {
        window.addEventListener('pagehide', clear);
        return () => {
            window.removeEventListener('pagehide', clear);
            release();
        };
    }, []);

    function detect(landscape: boolean) {
        const corners = current.current ? detectCardCorners(current.current.samples, landscape) : null;
        if (corners) setEdits((before) => ({ ...before, corners, rotation: 0 }));
        setDetected(corners ? 'found' : 'missing');
    }

    async function load(file: File, landscape = true) {
        const request = ++revision.current;
        setLoading(true);
        setError(null);
        try {
            const loaded = await loadCard(file);
            if (request !== revision.current) {
                releaseCard(loaded);
                return;
            }
            releaseCard(current.current);
            current.current = loaded;
            const corners = detectCardCorners(loaded.samples, landscape);
            setEdits(corners ? { ...initialEdits, corners } : initialEdits);
            setDetected(corners ? 'found' : 'missing');
            setImage(loaded);
        } catch (failure) {
            if (request === revision.current) setError(failure instanceof LocalImageError ? failure.code : 'invalidImage');
        } finally {
            if (request === revision.current) setLoading(false);
        }
    }

    function edit(changes: Partial<CardEdits>) {
        setEdits((before) => ({ ...before, ...changes }));
    }

    return { image, edits, loading, error, detected, load, detect, clear, edit };
}

export type CardSideState = ReturnType<typeof useCardSide>;
