import { useEffect, useRef, useState } from 'react';
import { LocalImageError, type LocalImageErrorCode } from '../photo/localImage';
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
    }

    useEffect(() => {
        window.addEventListener('pagehide', clear);
        return () => {
            window.removeEventListener('pagehide', clear);
            release();
        };
    }, []);

    async function load(file: File) {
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
            setEdits(initialEdits);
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

    return { image, edits, loading, error, load, clear, edit };
}

export type CardSideState = ReturnType<typeof useCardSide>;
