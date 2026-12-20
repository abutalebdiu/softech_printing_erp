import { useEffect, useRef, useState } from 'react';
import { LocalImageError, type LocalImageErrorCode } from '../photo/localImage';
import { appearsBlank, disposeScan, loadScan, scanDefaults, type ScanEdits } from './raster';

export type ScanPage = { id: number; source: HTMLCanvasElement; edits: ScanEdits; text: string; possibleBlank: boolean };
type IntakeError = LocalImageErrorCode | 'pageLimit';
export const pageLimit = 10;

export function useScanPages() {
    const revision = useRef(0);
    const inFlight = useRef(false);
    const nextId = useRef(1);
    const resources = useRef(new Map<number, HTMLCanvasElement>());
    const [pages, setPages] = useState<ScanPage[]>([]);
    const [selected, setSelected] = useState<number | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<IntakeError | null>(null);
    const page = pages.find((item) => item.id === selected) ?? pages[0] ?? null;

    function releaseAll() {
        revision.current++;
        inFlight.current = false;
        resources.current.forEach(disposeScan);
        resources.current.clear();
    }

    function clear() {
        releaseAll();
        setPages([]);
        setSelected(null);
        setLoading(false);
        setError(null);
    }

    useEffect(() => {
        window.addEventListener('pagehide', clear);
        return () => {
            window.removeEventListener('pagehide', clear);
            releaseAll();
        };
    }, []);

    async function add(inputs: (File | HTMLCanvasElement)[]) {
        if (inFlight.current || inputs.length === 0) return;
        const accepted = inputs.slice(0, Math.max(0, pageLimit - resources.current.size));
        if (accepted.length === 0) {
            setError('pageLimit');
            return;
        }
        const operation = ++revision.current;
        inFlight.current = true;
        setLoading(true);
        setError(accepted.length < inputs.length ? 'pageLimit' : null);
        const added: ScanPage[] = [];
        for (const input of accepted) {
            if (operation !== revision.current) return;
            let source: HTMLCanvasElement | null = null;
            try {
                source = await loadScan(input);
                if (operation !== revision.current) {
                    disposeScan(source);
                    return;
                }
                const possibleBlank = appearsBlank(source, scanDefaults);
                const id = nextId.current++;
                resources.current.set(id, source);
                added.push({ id, source, edits: scanDefaults, text: '', possibleBlank });
            } catch (failure) {
                if (source) disposeScan(source);
                if (operation === revision.current) setError(failure instanceof LocalImageError ? failure.code : 'invalidImage');
            }
        }

        if (operation === revision.current) {
            inFlight.current = false;
            setPages((previous) => [...previous, ...added]);
            if (added.length) setSelected(added[0].id);
            setLoading(false);
        }
    }

    function edit(id: number, changes: Partial<ScanEdits>) {
        setPages((previous) => previous.map((item) => {
            if (item.id !== id) return item;
            return { ...item, edits: { ...item.edits, ...changes }, possibleBlank: false };
        }));
    }

    function setText(id: number, text: string) {
        setPages((previous) => previous.map((item) => item.id === id ? { ...item, text } : item));
    }

    function remove(id: number) {
        const source = resources.current.get(id);
        if (source) disposeScan(source);
        resources.current.delete(id);
        const remaining = pages.filter((item) => item.id !== id);
        const index = pages.findIndex((item) => item.id === id);
        if (page?.id === id) setSelected((remaining[index] ?? remaining[index - 1])?.id ?? null);
        setPages(remaining);
        setError(null);
    }

    function reorder(id: number, direction: number) {
        setPages((previous) => {
            const index = previous.findIndex((item) => item.id === id);
            const target = index + direction;
            if (index < 0 || target < 0 || target >= previous.length) return previous;
            const reordered = [...previous];
            [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
            return reordered;
        });
    }

    function checkBlank(id: number) {
        const item = pages.find((entry) => entry.id === id);
        if (!item) return false;
        const possibleBlank = appearsBlank(item.source, item.edits);
        setPages((previous) => previous.map((entry) => entry.id === id ? { ...entry, possibleBlank } : entry));
        return possibleBlank;
    }

    return { pages, page, loading, error, add, clear, select: setSelected, edit, setText, remove, reorder, checkBlank };
}
