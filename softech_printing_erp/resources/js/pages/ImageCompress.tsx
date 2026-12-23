import { Head, usePage } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { compressCopy } from '../compress/copy';
import { LIMIT_KB, LONGEST_SIDES, QUALITY, SHRINK_ROUNDS, fitToLimit, outputName, savedPercent, shrunk, targetSize, wholeNumber } from '../compress/plan';
import { LanguageSwitch, primaryButton, textLink, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import { Notice } from '../layouts/ui';
import { canvasBlob } from '../photo/canvas';
import { downloadPhoto } from '../photo/exports';
import { LocalImageError, decodeLocalImage, type LocalImageErrorCode } from '../photo/localImage';

const MAX_PHOTOS = 20;

type Mode = 'quality' | 'size';
type Item = { id: number; file: File };
type Settings = { quality: number; limit: number | null; longest: number | null };
type Result = { key: string; url: string; blob: Blob; width: number; height: number; quality: number; fits: boolean; reduced: boolean };

const secondaryButton = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-800 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';
const control = 'mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-900';
const pause = (milliseconds: number) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));

/** Draws the photo at its new size and finds the quality; in size mode a photo that quality alone cannot bring under the limit is made smaller too. */
async function compress(file: File, settings: Settings, key: string, signal: AbortSignal): Promise<Result> {
    const bitmap = await decodeLocalImage(file);
    try {
        let size = targetSize(bitmap.width, bitmap.height, settings.longest);
        let reduced = false;
        for (let round = 0; ; round++) {
            signal.throwIfAborted();
            const canvas = document.createElement('canvas');
            canvas.width = size.width;
            canvas.height = size.height;
            const context = canvas.getContext('2d');
            if (!context) throw new Error('canvas');
            context.fillStyle = '#fff';
            context.fillRect(0, 0, size.width, size.height);
            context.imageSmoothingQuality = 'high';
            context.drawImage(bitmap, 0, 0, size.width, size.height);
            const encode = async (quality: number) => {
                signal.throwIfAborted();
                const blob = await canvasBlob(canvas, 'image/jpeg', quality / 100);
                signal.throwIfAborted();

                return blob;
            };
            const outcome = settings.limit === null
                ? { result: await encode(settings.quality), quality: settings.quality, fits: true }
                : await fitToLimit(encode, settings.limit);
            canvas.width = 0;
            canvas.height = 0;
            if (outcome.fits || round >= SHRINK_ROUNDS) {
                return { key, url: URL.createObjectURL(outcome.result), blob: outcome.result, width: size.width, height: size.height, quality: outcome.quality, fits: outcome.fits, reduced };
            }
            size = shrunk(size);
            reduced = true;
        }
    } finally {
        bitmap.close();
    }
}

export default function ImageCompress() {
    const { locale, links } = usePage<SharedProps>().props;
    const copy = compressCopy[locale];
    const numbers = useMemo(() => new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { maximumFractionDigits: 1 }), [locale]);
    const [mode, setMode] = useState<Mode>('quality');
    const [quality, setQuality] = useState(QUALITY.standard);
    const [limitText, setLimitText] = useState('200');
    const [longestText, setLongestText] = useState('');
    const [items, setItems] = useState<Item[]>([]);
    const [results, setResults] = useState<Record<number, Result>>({});
    const [failed, setFailed] = useState<Record<number, string>>({});
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<LocalImageErrorCode | 'tooMany' | null>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const nextId = useRef(1);
    const itemsRef = useRef<Item[]>([]);
    const resultsRef = useRef<Record<number, Result>>({});
    const leave = useDraftConfirmation(items.length > 0, copy.leave);

    const limitKB = wholeNumber(limitText, LIMIT_KB.min, LIMIT_KB.max);
    const limitValid = mode === 'quality' || limitKB !== null;
    const settings = useMemo<Settings | null>(() => (limitValid ? { quality, limit: mode === 'size' && limitKB !== null ? limitKB * 1000 : null, longest: longestText === '' ? null : Number(longestText) } : null),
        [limitKB, limitValid, longestText, mode, quality]);
    const key = settings === null ? '' : [settings.quality, settings.limit, settings.longest].join('|');

    function forget(id: number) {
        const old = resultsRef.current[id];
        if (old) URL.revokeObjectURL(old.url);
        const { [id]: removed, ...rest } = resultsRef.current;
        void removed;
        resultsRef.current = rest;
    }

    function clearAll() {
        for (const item of itemsRef.current) forget(item.id);
        itemsRef.current = [];
        resultsRef.current = {};
        setItems([]);
        setResults({});
        setFailed({});
        setLoading(false);
        setError(null);
    }

    function removeItem(id: number) {
        forget(id);
        itemsRef.current = itemsRef.current.filter((item) => item.id !== id);
        setItems(itemsRef.current);
        setResults(resultsRef.current);
    }

    useEffect(() => {
        window.addEventListener('pagehide', clearAll);

        return () => {
            window.removeEventListener('pagehide', clearAll);
            clearAll();
        };
    }, []);

    useEffect(() => {
        if (settings === null) return;
        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            for (const item of itemsRef.current) {
                if (controller.signal.aborted) return;
                if (resultsRef.current[item.id]?.key === key) continue;
                try {
                    const result = await compress(item.file, settings, key, controller.signal);
                    if (controller.signal.aborted || !itemsRef.current.some((entry) => entry.id === item.id)) {
                        URL.revokeObjectURL(result.url);

                        return;
                    }
                    forget(item.id);
                    resultsRef.current = { ...resultsRef.current, [item.id]: result };
                    setResults(resultsRef.current);
                    setFailed((current) => ({ ...current, [item.id]: '' }));
                } catch {
                    if (!controller.signal.aborted) setFailed((current) => ({ ...current, [item.id]: key }));
                }
            }
        }, 250);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [items, key, settings]);

    async function addFiles(files: File[]) {
        setError(null);
        const room = MAX_PHOTOS - itemsRef.current.length;
        if (files.length > room) setError('tooMany');
        setLoading(true);
        for (const file of files.slice(0, Math.max(0, room))) {
            try {
                const probe = await decodeLocalImage(file);
                probe.close();
                itemsRef.current = [...itemsRef.current, { id: nextId.current++, file }];
                setItems(itemsRef.current);
            } catch (failure) {
                setError(failure instanceof LocalImageError ? failure.code : 'invalidImage');
            }
        }
        setLoading(false);
    }

    async function downloadEvery() {
        for (const item of itemsRef.current) {
            const result = resultsRef.current[item.id];
            if (!result?.fits) continue;
            downloadPhoto(result.blob, outputName(item.file.name, result.width, result.height));
            await pause(450);
        }
    }

    const downloadable = items.filter((item) => results[item.id]?.key === key && results[item.id].fits);
    const kb = (bytes: number) => `${numbers.format(bytes / 1000)} KB`;

    return (
        <>
            <Head title={copy.title} />
            <header className="border-b border-slate-200 bg-white">
                <nav className="mx-auto flex min-h-17 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
                    <a href={links.home} className={textLink}>{copy.home}</a>
                    <LanguageSwitch />
                </nav>
            </header>
            <main className="mx-auto max-w-6xl p-4 sm:p-6 lg:py-9">
                <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{copy.title}</h1>
                <p className="mt-2 text-slate-700">{copy.privacy}</p>
                <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
                    <section className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="compress-files">
                        <h2 id="compress-files" className="text-lg font-semibold">{copy.files}</h2>
                        <div className="flex flex-wrap gap-2">
                            <input id="compress-file" ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp" hidden
                                onChange={(event) => {
                                    const files = Array.from(event.currentTarget.files ?? []);
                                    event.currentTarget.value = '';
                                    if (files.length) void addFiles(files);
                                }} />
                            <button type="button" onClick={() => fileRef.current?.click()} className={primaryButton}>{items.length ? copy.addMore : copy.choose}</button>
                            {(items.length > 0 || loading) && <button type="button" onClick={clearAll} className={secondaryButton}>{copy.clearAll}</button>}
                        </div>
                        {loading && <p role="status" className="font-medium text-blue-800">{copy.opening}</p>}
                        {error && <Notice tone="error">{copy[error]}</Notice>}
                        {items.length === 0 ? <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-slate-700">{copy.empty}</p> : (
                            <ul className="space-y-3">
                                {items.map((item) => {
                                    const result = results[item.id];
                                    const current = result?.key === key ? result : null;
                                    const broken = key !== '' && failed[item.id] === key;
                                    const larger = current !== null && current.blob.size >= item.file.size;

                                    return (
                                        <li key={item.id} data-photo={item.file.name} className="rounded-xl border border-slate-200 p-3">
                                            <div className="flex items-start gap-3">
                                                <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                                                    {result && <img src={result.url} alt={copy.result} className="max-h-full max-w-full object-contain" />}
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <p className="wrap-anywhere font-semibold text-slate-900">{item.file.name}</p>
                                                    {!current && !broken && settings && <p role="status" className="text-sm text-blue-800">{copy.preparing}</p>}
                                                    {broken && <p role="alert" className="text-sm text-red-800">{copy.exportError}</p>}
                                                    {current && (
                                                        <>
                                                            <p className="text-sm text-slate-700" data-metrics>
                                                                {copy.before}: {kb(item.file.size)} · {copy.after}: {kb(current.blob.size)} · {copy.savedBy}: {numbers.format(savedPercent(item.file.size, current.blob.size))}%
                                                            </p>
                                                            <p className="text-sm text-slate-700">
                                                                {numbers.format(current.width)} × {numbers.format(current.height)} {copy.px} · {copy.qualityUsed}: {numbers.format(current.quality)}
                                                            </p>
                                                            {current.reduced && <p className="text-sm text-slate-700">{copy.reduced}</p>}
                                                            <p className={'text-sm font-semibold ' + (!current.fits || larger ? 'text-amber-800' : 'text-green-800')}>
                                                                {!current.fits ? copy.over : larger ? copy.notSmaller : copy.fits}
                                                            </p>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="mt-3 flex flex-wrap gap-2">
                                                <button type="button" className={primaryButton} disabled={!current?.fits}
                                                    onClick={() => current && downloadPhoto(current.blob, outputName(item.file.name, current.width, current.height))}>{copy.download}</button>
                                                <button type="button" className={secondaryButton} onClick={() => removeItem(item.id)}>{copy.remove}</button>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                        {downloadable.length > 1 && (
                            <div className="space-y-1">
                                <button type="button" className={primaryButton} onClick={() => void downloadEvery()}>{copy.downloadAll}</button>
                                <p className="text-sm text-slate-700">{copy.downloadAllHint}</p>
                            </div>
                        )}
                    </section>
                    <section className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" aria-labelledby="compress-settings">
                        <h2 id="compress-settings" className="text-lg font-semibold">{copy.settings}</h2>
                        <fieldset>
                            <legend className="font-medium">{copy.mode}</legend>
                            <div className="flex flex-wrap gap-x-6">
                                {(['quality', 'size'] as const).map((option) => (
                                    <label key={option} className="flex min-h-11 items-center gap-3">
                                        <input type="radio" name="compress-mode" className="size-5" checked={mode === option} onChange={() => setMode(option)} />
                                        {option === 'quality' ? copy.modeQuality : copy.modeSize}
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                        {mode === 'quality' ? (
                            <div>
                                <label htmlFor="compress-quality" className="block font-medium">{copy.quality}: {numbers.format(quality)}</label>
                                <input id="compress-quality" type="range" min={QUALITY.min} max={QUALITY.max} step={1} value={quality} className="mt-1 block h-11 w-full accent-blue-700"
                                    aria-describedby="compress-quality-hint" onChange={(event) => setQuality(Number(event.currentTarget.value))} />
                                <p id="compress-quality-hint" className="text-sm text-slate-700">{copy.qualityHint}</p>
                            </div>
                        ) : (
                            <div>
                                <label htmlFor="compress-limit" className="block font-medium">{copy.limit}</label>
                                <input id="compress-limit" inputMode="numeric" maxLength={6} className={control} value={limitText} aria-invalid={limitKB === null}
                                    aria-describedby={limitKB === null ? 'compress-limit-error' : 'compress-limit-hint'} onChange={(event) => setLimitText(event.currentTarget.value)} />
                                {limitKB === null ? <p id="compress-limit-error" role="alert" className="mt-1 text-sm font-medium text-red-800">{copy.limitError}</p>
                                    : <p id="compress-limit-hint" className="mt-1 text-sm text-slate-700">{copy.limitHint}</p>}
                            </div>
                        )}
                        <div>
                            <label htmlFor="compress-longest" className="block font-medium">{copy.longest}</label>
                            <select id="compress-longest" className={control} value={longestText} onChange={(event) => setLongestText(event.currentTarget.value)}>
                                <option value="">{copy.original}</option>
                                {LONGEST_SIDES.map((side) => <option key={side} value={side}>{numbers.format(side)} {copy.px}</option>)}
                            </select>
                        </div>
                        <p className="text-sm text-slate-700">{copy.output}</p>
                    </section>
                </div>
            </main>
        </>
    );
}
