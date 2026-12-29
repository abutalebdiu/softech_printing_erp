import { usePage } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { primaryButton, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import ToolFrame from '../layouts/ToolFrame';
import ToolSteps from '../layouts/ToolSteps';
import { PanelTabs } from '../layouts/page';
import { IconLabel, Notice } from '../layouts/ui';
import { downloadPhoto } from '../photo/exports';
import { LocalImageError, type LocalImageErrorCode } from '../photo/localImage';
import { resizeCopy } from '../resize/copy';
import { formPresets, presetGroups, presetsFor, type FormPresetId, type FormTarget } from '../resize/presets';
import { encodePhoto, integerIn, loadPhoto, releasePhoto, renderPhoto, type Fit, type PhotoSettings } from '../resize/raster';
import type { SignatureFormat } from '../signature/raster';
import PageTitle from '../layouts/PageTitle';

const MAX_PHOTOS = 20;

type Options = { preset: FormPresetId | 'custom'; width: string; height: string; limit: string; format: SignatureFormat; dpi: number; fit: Fit };
type Item = { id: number; name: string; source: HTMLCanvasElement; x: number; y: number; zoom: number };
type Result = { key: string; url: string; blob: Blob; width: number; height: number; quality: number | null; fits: boolean; enlarged: boolean };

const defaults: Options = { preset: 'custom', width: '300', height: '300', limit: '100', format: 'image/jpeg', dpi: 300, fit: 'fill' };
const secondaryButton = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-800 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';
const control = 'mt-1 min-h-11 w-full rounded-lg border border-field bg-white px-3 text-slate-900';
const slider = 'mt-1 block h-11 w-full accent-blue-700 disabled:opacity-50';

function fileName(item: Item, result: Result): string {
    const base = item.name.replace(/\.[^.]+$/, '').replace(/[^\w\u0980-\u09FF-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'photo';

    return `${base}-${result.width}x${result.height}.${result.blob.type === 'image/png' ? 'png' : 'jpg'}`;
}

const pause = (milliseconds: number) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));

export default function PhotoResize({ shop }: { shop: { name_bn: string; name_en: string | null } | null }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = resizeCopy[locale];
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { maximumFractionDigits: 2 });
    const [options, setOptions] = useState<Options>(defaults);
    const [items, setItems] = useState<Item[]>([]);
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const [panel, setPanel] = useState<'settings' | 'crop'>('settings');
    const [results, setResults] = useState<Record<number, Result>>({});
    const [failed, setFailed] = useState<Record<number, string>>({});
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<LocalImageErrorCode | 'tooMany' | null>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const revision = useRef(0);
    const nextId = useRef(1);
    const itemsRef = useRef<Item[]>([]);
    const resultsRef = useRef<Record<number, Result>>({});
    useDraftConfirmation(items.length > 0, copy.leave);

    const width = integerIn(options.width, 16, 4000);
    const height = integerIn(options.height, 16, 4000);
    const maxKB = integerIn(options.limit, 1, 5000);
    const validLimit = options.limit.trim() === '' || maxKB !== null;
    const target: FormTarget | null = options.preset === 'custom' ? null : formPresets.find((preset) => preset.id === options.preset)?.photo ?? null;
    const signatureTarget = options.preset === 'custom' ? null : formPresets.find((preset) => preset.id === options.preset)?.signature ?? null;
    const minBytes = target?.minKB != null ? target.minKB * 1000 : null;
    const settings = useMemo<PhotoSettings | null>(() => {
        if (width === null || height === null || !validLimit) return null;

        return { width, height, format: options.format, dpi: options.dpi, limit: maxKB === null ? null : maxKB * 1000 };
    }, [height, maxKB, options.dpi, options.format, validLimit, width]);
    const selected = items.find((item) => item.id === selectedId) ?? items[0] ?? null;

    function keyFor(item: Item): string {
        return [settings?.width, settings?.height, settings?.format, settings?.dpi, settings?.limit, options.fit, item.x.toFixed(3), item.y.toFixed(3), item.zoom.toFixed(2)].join('|');
    }

    function forget(id: number) {
        const old = resultsRef.current[id];
        if (old) URL.revokeObjectURL(old.url);
        const { [id]: removed, ...rest } = resultsRef.current;
        void removed;
        resultsRef.current = rest;
    }

    function clearAll() {
        revision.current++;
        for (const item of itemsRef.current) {
            forget(item.id);
            releasePhoto(item.source);
        }
        itemsRef.current = [];
        resultsRef.current = {};
        setItems([]);
        setResults({});
        setFailed({});
        setSelectedId(null);
        setPanel('settings');
        setLoading(false);
        setError(null);
    }

    function removeItem(id: number) {
        const item = itemsRef.current.find((entry) => entry.id === id);
        forget(id);
        if (item) releasePhoto(item.source);
        itemsRef.current = itemsRef.current.filter((entry) => entry.id !== id);
        setItems(itemsRef.current);
        setResults(resultsRef.current);
        setSelectedId((current) => (current === id ? null : current));
    }

    function change(id: number, patch: Partial<Pick<Item, 'x' | 'y' | 'zoom'>>) {
        itemsRef.current = itemsRef.current.map((item) => (item.id === id ? { ...item, ...patch } : item));
        setItems(itemsRef.current);
    }

    useEffect(() => {
        window.addEventListener('pagehide', clearAll);

        return () => {
            window.removeEventListener('pagehide', clearAll);
            clearAll();
        };
    }, []);

    useEffect(() => {
        if (!settings) return;
        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            for (const item of itemsRef.current) {
                if (controller.signal.aborted) return;
                const key = keyFor(item);
                if (resultsRef.current[item.id]?.key === key) continue;
                try {
                    const { canvas, enlarged } = renderPhoto(item.source, settings, { fit: options.fit, x: item.x, y: item.y, zoom: item.zoom });
                    const encoded = await encodePhoto(canvas, settings, controller.signal);
                    canvas.width = 0;
                    canvas.height = 0;
                    if (controller.signal.aborted || !itemsRef.current.some((entry) => entry.id === item.id)) return;
                    forget(item.id);
                    resultsRef.current = { ...resultsRef.current, [item.id]: { key, url: URL.createObjectURL(encoded.blob), blob: encoded.blob,
                        width: settings.width, height: settings.height, quality: encoded.quality, fits: encoded.fits, enlarged } };
                    setResults(resultsRef.current);
                    setFailed((current) => ({ ...current, [item.id]: '' }));
                } catch {
                    if (!controller.signal.aborted) setFailed((current) => ({ ...current, [item.id]: key }));
                }
            }
        }, 150);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [items, settings, options.fit]);

    async function addFiles(files: File[]) {
        const load = revision.current;
        setError(null);
        const room = MAX_PHOTOS - itemsRef.current.length;
        if (files.length > room) setError('tooMany');
        setLoading(true);
        for (const file of files.slice(0, Math.max(0, room))) {
            try {
                const source = await loadPhoto(file);
                if (load !== revision.current) {
                    releasePhoto(source);
                    return;
                }
                const item: Item = { id: nextId.current++, name: file.name, source, x: 0.5, y: 0.5, zoom: 1 };
                itemsRef.current = [...itemsRef.current, item];
                setItems(itemsRef.current);
                setSelectedId((current) => current ?? item.id);
            } catch (failure) {
                if (load === revision.current) setError(failure instanceof LocalImageError ? failure.code : 'invalidImage');
            }
        }
        if (load === revision.current) setLoading(false);
    }

    function choosePreset(value: string) {
        if (value === 'custom') {
            setOptions({ ...options, preset: 'custom' });

            return;
        }
        const preset = formPresets.find((entry) => entry.id === value);
        if (!preset?.photo) return;
        setOptions({ ...options, preset: preset.id, width: String(preset.photo.width), height: String(preset.photo.height),
            limit: preset.photo.maxKB === null ? '' : String(preset.photo.maxKB), format: preset.photo.format });
    }

    function edit(patch: Partial<Options>) {
        setOptions({ ...options, ...patch, preset: 'custom' });
    }

    function describe(entry: FormTarget | null): string {
        if (!entry) return copy.presetNoSignature;
        const limits = [entry.minKB !== null ? `${copy.atLeast} ${numbers.format(entry.minKB)} KB` : null,
            entry.maxKB !== null ? `${copy.upTo} ${numbers.format(entry.maxKB)} KB` : copy.noLimit].filter(Boolean).join(', ');

        return `${numbers.format(entry.width)} × ${numbers.format(entry.height)} ${copy.px} · ${entry.format === 'image/png' ? 'PNG' : 'JPG'} · ${limits}`;
    }

    async function downloadEvery() {
        for (const item of itemsRef.current) {
            const result = resultsRef.current[item.id];
            if (!result?.fits) continue;
            downloadPhoto(result.blob, fileName(item, result));
            await pause(450);
        }
    }

    const ready = items.filter((item) => results[item.id]?.key === keyFor(item));
    const downloadable = ready.filter((item) => results[item.id].fits);
    const selectedResult = selected ? results[selected.id] : null;
    const selectedReady = selected !== null && selectedResult?.key === keyFor(selected);

    return (
        <ToolFrame title={copy.title} homeLabel={copy.home} width="max-w-6xl" fill>
            <PageTitle>{copy.title}</PageTitle>
            {shop && <p className="mt-1 font-medium text-blue-900">{locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn}</p>}
            <p className="mt-2 text-slate-700">{copy.privacy}</p>
            <ToolSteps chosen={items.length > 0} />
            <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_28rem]">
                <section className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="photo-files">
                    <h2 id="photo-files" className="text-lg font-semibold">{copy.files}</h2>
                    <div className="flex flex-wrap gap-2">
                        <input id="photo-file" ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp" hidden
                            onChange={(event) => {
                                const files = Array.from(event.currentTarget.files ?? []);
                                event.currentTarget.value = '';
                                if (files.length) void addFiles(files);
                            }} />
                        <button type="button" onClick={() => fileRef.current?.click()} className={primaryButton}><IconLabel icon={items.length ? 'plus' : 'upload'}>{items.length ? copy.addMore : copy.choose}</IconLabel></button>
                        {(items.length > 0 || loading) && <button type="button" onClick={clearAll} className={secondaryButton}><IconLabel icon="trash">{copy.clearAll}</IconLabel></button>}
                    </div>
                    {loading && <p role="status" className="font-medium text-blue-800">{copy.opening}</p>}
                    {error && <Notice tone="error">{copy[error]}</Notice>}
                    {items.length === 0 ? <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-slate-700">{copy.empty}</p> : (
                        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,30rem),1fr))] items-start gap-3">
                            {items.map((item) => {
                                const result = results[item.id];
                                const current = result?.key === keyFor(item) ? result : null;
                                const broken = failed[item.id] === keyFor(item);
                                const small = current !== null && minBytes !== null && current.blob.size < minBytes;
                                return (
                                    <li key={item.id} data-photo={item.name}
                                        className={'rounded-xl border p-3 ' + (item.id === selected?.id ? 'border-blue-700 bg-blue-50/40' : 'border-slate-200')}>
                                        <div className="flex items-start gap-3">
                                            <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                                                {result && <img src={result.url} alt={copy.result} className="max-h-full max-w-full object-contain" />}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <p className="wrap-anywhere font-semibold text-slate-900">{item.name}</p>
                                                {!current && !broken && settings && <p role="status" className="text-sm text-blue-800">{copy.preparing}</p>}
                                                {broken && <p role="alert" className="text-sm text-red-800">{copy.exportError}</p>}
                                                {current && (
                                                    <>
                                                        <p className="text-sm text-slate-700" data-metrics>
                                                            {numbers.format(current.width)} × {numbers.format(current.height)} {copy.px} · {numbers.format(current.blob.size / 1000)} KB
                                                        </p>
                                                        <p className={'text-sm font-semibold ' + (current.fits && !small ? 'text-green-800' : current.fits ? 'text-amber-800' : 'text-red-800')}>
                                                            {!current.fits ? copy.over : small ? copy.under : copy.fits}
                                                        </p>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                        <div className="mt-3 flex flex-wrap gap-2">
                                            <button type="button" className={secondaryButton} aria-pressed={item.id === selected?.id} onClick={() => { setSelectedId(item.id); setPanel('crop'); }}><IconLabel icon="crop">{copy.adjust}</IconLabel></button>
                                            <button type="button" className={primaryButton} disabled={!current?.fits}
                                                onClick={() => current && downloadPhoto(current.blob, fileName(item, current))}><IconLabel icon="download">{copy.download}</IconLabel></button>
                                            <button type="button" className={secondaryButton} onClick={() => removeItem(item.id)}><IconLabel icon="trash">{copy.remove}</IconLabel></button>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    {downloadable.length > 1 && <div className="space-y-1">
                        <button type="button" className={primaryButton} onClick={() => void downloadEvery()}><IconLabel icon="download">{copy.downloadAll}</IconLabel></button>
                        <p className="text-sm text-slate-700">{copy.downloadAllHint}</p>
                    </div>}
                </section>
                <div className="min-w-0 space-y-3">
                    <PanelTabs label={copy.settings} current={panel} onChange={setPanel}
                        tabs={[{ id: 'settings', label: copy.settings, icon: 'sliders' }, { id: 'crop', label: copy.adjust, icon: 'crop' }]} />
                    <div id="panel-settings" role="tabpanel" aria-labelledby="tab-settings" hidden={panel !== 'settings'}>
                        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" aria-labelledby="photo-settings">
                            <h2 className="sr-only" id="photo-settings">{copy.settings}</h2>
                            <label className="block font-medium">{copy.preset}
                                <select id="photo-preset" className={control} value={options.preset} onChange={(event) => choosePreset(event.target.value)}>
                                    <option value="custom">{copy.presetCustom}</option>
                                    {presetGroups.map((group) => <optgroup key={group} label={copy.groups[group]}>
                                        {presetsFor('photo').filter((preset) => preset.group === group).map((preset) => <option key={preset.id} value={preset.id}>{copy.presets[preset.id]}</option>)}
                                    </optgroup>)}
                                </select>
                            </label>
                            {options.preset !== 'custom' && target && <div className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm text-slate-800" data-preset-note>
                                <p><span className="font-semibold">{copy.presetPhoto}:</span> {describe(target)}</p>
                                <p><span className="font-semibold">{copy.presetSignature}:</span> {describe(signatureTarget)}</p>
                                <p>{copy.sources[options.preset]}</p>
                                <p>{copy.presetChecked}</p>
                            </div>}
                            <Notice tone="neutral" className="text-sm">{copy.presetWarning}</Notice>
                            <div className="grid grid-cols-2 gap-3">
                                {(['width', 'height'] as const).map((field) => <label key={field} className="block font-medium">
                                    {copy[field]}
                                    <input id={'photo-' + field} inputMode="numeric" maxLength={4} className={control} value={options[field]}
                                        aria-invalid={(field === 'width' ? width : height) === null}
                                        onChange={(event) => edit({ [field]: event.target.value })} />
                                </label>)}
                                {(width === null || height === null) && <p role="alert" className="col-span-2 text-sm text-red-800">{copy.dimensionError}</p>}
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <label className="block font-medium">{copy.format}
                                    <select id="photo-format" className={control} value={options.format} onChange={(event) => edit({ format: event.target.value as SignatureFormat })}>
                                        <option value="image/jpeg">JPG</option>
                                        <option value="image/png">PNG</option>
                                    </select>
                                </label>
                                <label className="block font-medium">{copy.limit}
                                    <input id="photo-limit" className={control} inputMode="numeric" maxLength={4} value={options.limit} aria-invalid={!validLimit}
                                        onChange={(event) => edit({ limit: event.target.value })} />
                                    {validLimit ? <span className="mt-1 block text-sm font-normal text-slate-700">{copy.optionalLimit}</span>
                                        : <span role="alert" className="mt-1 block text-sm font-normal text-red-800">{copy.sizeError}</span>}
                                </label>
                            </div>
                            <label className="block font-medium">{copy.fit}
                                <select id="photo-fit" className={control} value={options.fit} onChange={(event) => setOptions({ ...options, fit: event.target.value as Fit })}>
                                    <option value="fill">{copy.fitFill}</option>
                                    <option value="contain">{copy.fitContain}</option>
                                </select>
                            </label>
                            <details className="border-t border-slate-200">
                                <summary className="min-h-11 cursor-pointer py-3 font-semibold text-blue-900"><IconLabel icon="sliders">{copy.advanced}</IconLabel></summary>
                                <label className="block font-medium" htmlFor="photo-dpi">{copy.dpi}</label>
                                <select id="photo-dpi" className={control} value={options.dpi} onChange={(event) => setOptions({ ...options, dpi: Number(event.target.value) })}>
                                    {[72, 96, 150, 300, 600].map((dpi) => <option value={dpi} key={dpi}>{numbers.format(dpi)}</option>)}
                                </select>
                            </details>
                        </section>
                    </div>
                    <div id="panel-crop" role="tabpanel" aria-labelledby="tab-crop" hidden={panel !== 'crop'}>
                    {!selected && <p className="rounded-2xl border border-slate-200 bg-white p-4 text-slate-700 sm:p-5">{copy.empty}</p>}
                    {selected && <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" aria-labelledby="photo-adjust">
                        <h2 className="text-lg font-semibold" id="photo-adjust">{copy.adjusting}</h2>
                        <p className="wrap-anywhere text-sm font-medium text-slate-800">{selected.name}</p>
                        <div className="grid min-h-22 place-items-center rounded-lg border border-slate-200 bg-slate-100 p-3">
                            {selectedResult && <img src={selectedResult.url} alt={copy.result} className="block max-h-64 max-w-full object-contain" />}
                        </div>
                        {options.fit === 'contain' && <p className="text-sm text-slate-700">{copy.adjustOff}</p>}
                        <label className="block font-medium">{copy.horizontal}
                            <input id="photo-x" type="range" min={0} max={100} step={1} className={slider} disabled={options.fit === 'contain'}
                                value={Math.round(selected.x * 100)} onChange={(event) => change(selected.id, { x: Number(event.target.value) / 100 })} />
                        </label>
                        <label className="block font-medium">{copy.vertical}
                            <input id="photo-y" type="range" min={0} max={100} step={1} className={slider} disabled={options.fit === 'contain'}
                                value={Math.round(selected.y * 100)} onChange={(event) => change(selected.id, { y: Number(event.target.value) / 100 })} />
                        </label>
                        <label className="block font-medium">{copy.zoom}
                            <input id="photo-zoom" type="range" min={100} max={300} step={5} className={slider} disabled={options.fit === 'contain'}
                                value={Math.round(selected.zoom * 100)} onChange={(event) => change(selected.id, { zoom: Number(event.target.value) / 100 })} />
                        </label>
                        <button type="button" className={secondaryButton} disabled={options.fit === 'contain'} onClick={() => change(selected.id, { x: 0.5, y: 0.5, zoom: 1 })}><IconLabel icon="target">{copy.center}</IconLabel></button>
                        {selectedReady && selectedResult && <ul className="space-y-1 text-sm text-slate-700">
                            {!selectedResult.fits && <li className="font-semibold text-red-800">{copy.overLimit}</li>}
                            {selectedResult.fits && minBytes !== null && selectedResult.blob.size < minBytes && <li>{copy.underMin.replace('{min}', numbers.format((minBytes ?? 0) / 1000))}</li>}
                            {selectedResult.enlarged && <li>{copy.enlarged}</li>}
                            {selectedResult.quality !== null && selectedResult.quality < 55 && <li>{copy.lowQuality}</li>}
                        </ul>}
                        {(width === null || height === null) && <p role="alert" className="text-sm text-red-800">{copy.dimensionError}</p>}
                        {!validLimit && <p role="alert" className="text-sm text-red-800">{copy.sizeError}</p>}
                    </section>}
                    </div>
                </div>
            </div>
        </ToolFrame>
    );
}
