import { usePage } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { primaryButton, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import ToolFrame from '../layouts/ToolFrame';
import ToolSteps from '../layouts/ToolSteps';
import { PanelTabs } from '../layouts/page';
import { downloadPhoto } from '../photo/exports';
import type { Point } from '../photo/geometry';
import { LocalImageError, type LocalImageErrorCode } from '../photo/localImage';
import { signatureCopy } from '../signature/copy';
import { cropBetween, encodeSignature, fullCrop, inkCrop, integerIn, loadSignature, pointOn, releaseSignature, renderSignature,
    signatureSizes, type Crop, type OutputSettings, type SignatureFormat } from '../signature/raster';
import { Notice, IconLabel } from '../layouts/ui';
import { resizeCopy } from '../resize/copy';
import { formPresets, presetGroups, presetsFor, type FormPresetId } from '../resize/presets';
import PageTitle from '../layouts/PageTitle';

type Options = {
    preset: keyof typeof signatureSizes | 'custom'; width: string; height: string;
    format: SignatureFormat; limit: string; dpi: number; transparent: boolean; cleanup: boolean;
};
type Job = { source: HTMLCanvasElement; crop: Crop; settings: OutputSettings };
type Result = {
    job: Job; url: string; blob: Blob; quality: number | null; fits: boolean; lowInk: boolean; enlarged: boolean;
};
type CropFields = { left: string; top: string; cropWidth: string; cropHeight: string };

const defaults: Options = { preset: 'compact', width: '300', height: '80', format: 'image/jpeg', limit: '60', dpi: 300, transparent: false, cleanup: false };
const secondaryButton = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-800 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';
const control = 'mt-1 min-h-11 w-full rounded-lg border border-field bg-white px-3 text-slate-900';
const cropFields = ['left', 'top', 'cropWidth', 'cropHeight'] as const;

function cropInputs(crop: Crop): CropFields {
    return { left: String(Math.round(crop.x * 100)), top: String(Math.round(crop.y * 100)),
        cropWidth: String(Math.round(crop.width * 100)), cropHeight: String(Math.round(crop.height * 100)) };
}

export default function SignatureResize({ shop }: { shop: { name_bn: string; name_en: string | null } | null }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = signatureCopy[locale];
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { maximumFractionDigits: 2 });
    const form = resizeCopy[locale];
    const [options, setOptions] = useState<Options>(defaults);
    const [formPreset, setFormPreset] = useState<FormPresetId | ''>('');
    const [panel, setPanel] = useState<'size' | 'file'>('size');
    const [source, setSource] = useState<HTMLCanvasElement | null>(null);
    const [crop, setCrop] = useState(fullCrop);
    const [draft, setDraft] = useState<Crop | null>(null);
    const [manual, setManual] = useState<CropFields>(() => cropInputs(fullCrop));
    const [result, setResult] = useState<Result | null>(null);
    const [failedJob, setFailedJob] = useState<Job | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<LocalImageErrorCode | 'cropError' | 'noTrim' | null>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const previewRef = useRef<HTMLCanvasElement>(null);
    const sourceRef = useRef<HTMLCanvasElement | null>(null);
    const revision = useRef(0);
    const activeEncode = useRef<AbortController | null>(null);
    const drag = useRef<{ id: number; start: Point } | null>(null);
    useDraftConfirmation(!!source, copy.leave);

    const width = integerIn(options.width, 16, 2400);
    const height = integerIn(options.height, 16, 2400);
    const maxKB = integerIn(options.limit, 1, 5000);
    const validDimensions = options.preset !== 'custom' || (width !== null && height !== null);
    const validLimit = options.limit.trim() === '' || maxKB !== null;
    const job = useMemo<Job | null>(() => {
        if (!source || !validLimit) return null;
        const manualSize = width !== null && height !== null ? { width, height } : null;
        const size = options.preset === 'custom' ? manualSize : signatureSizes[options.preset];
        if (!size) return null;
        return { source, crop, settings: { ...size, format: options.format, dpi: options.dpi, transparent: options.transparent,
            cleanup: options.cleanup, limit: maxKB === null ? null : maxKB * 1000 } };
    }, [crop, height, maxKB, options, source, validLimit, width]);
    const ready = job && result?.job === job ? result : null;
    const failed = failedJob !== null && failedJob === job;
    const outline = draft ?? crop;
    const formTarget = formPreset ? formPresets.find((entry) => entry.id === formPreset)?.signature ?? null : null;
    const formActive = formPreset !== '' && formTarget !== null && options.preset === 'custom' && options.width === String(formTarget.width)
        && options.height === String(formTarget.height) && options.limit === (formTarget.maxKB === null ? '' : String(formTarget.maxKB)) && options.format === formTarget.format;

    function release() {
        revision.current++;
        activeEncode.current?.abort();
        releaseSignature(sourceRef.current);
        sourceRef.current = null;
    }

    function setCropArea(area: Crop) {
        setCrop(area);
        setManual(cropInputs(area));
        setError(null);
    }

    function clear() {
        release();
        drag.current = null;
        setDraft(null);
        setSource(null);
        setResult(null);
        setFailedJob(null);
        setLoading(false);
        setCropArea(fullCrop);
    }

    useEffect(() => {
        window.addEventListener('pagehide', clear);
        return () => {
            window.removeEventListener('pagehide', clear);
            release();
        };
    }, []);

    useEffect(() => {
        const target = previewRef.current;
        if (!source || !target) return;
        const scale = 720 / Math.max(source.width, source.height);
        target.width = Math.max(1, Math.round(source.width * scale));
        target.height = Math.max(1, Math.round(source.height * scale));
        target.getContext('2d')?.drawImage(source, 0, 0, target.width, target.height);
    }, [source]);

    useEffect(() => {
        if (!job) return;
        const controller = new AbortController();
        activeEncode.current = controller;
        let url: string | null = null;
        const timer = window.setTimeout(async () => {
            try {
                const { canvas, lowInk, enlarged } = renderSignature(job.source, job.crop, job.settings);
                const encoded = await encodeSignature(canvas, job.settings, controller.signal);
                if (controller.signal.aborted) return;
                url = URL.createObjectURL(encoded.blob);
                setResult({ ...encoded, job, url, lowInk, enlarged });
            } catch {
                if (!controller.signal.aborted) setFailedJob(job);
            }
        }, 130);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
            if (url) URL.revokeObjectURL(url);
        };
    }, [job]);

    async function selectFile(file: File) {
        const load = ++revision.current;
        setError(null);
        setLoading(true);
        try {
            const incoming = await loadSignature(file);
            if (load !== revision.current) {
                releaseSignature(incoming);
                return;
            }
            activeEncode.current?.abort();
            releaseSignature(sourceRef.current);
            sourceRef.current = incoming;
            drag.current = null;
            setDraft(null);
            setCropArea(fullCrop);
            setSource(incoming);
        } catch (failure) {
            if (load === revision.current) setError(failure instanceof LocalImageError ? failure.code : 'invalidImage');
        } finally {
            if (load === revision.current) setLoading(false);
        }
    }

    function trim() {
        if (!source) return;
        const area = inkCrop(source);
        if (area) setCropArea(area);
        else setError('noTrim');
    }

    function manualCrop(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const [left, top, wide, high] = cropFields.map((field) => integerIn(manual[field], 0, 100));
        if (left === null || top === null || wide === null || high === null || wide < 1 || high < 1 || left + wide > 100 || top + high > 100) {
            setError('cropError');
            return;
        }
        setCropArea({ x: left / 100, y: top / 100, width: wide / 100, height: high / 100 });
    }

    function moveCrop(event: PointerEvent<HTMLDivElement>) {
        if (drag.current?.id !== event.pointerId) return;
        setDraft(cropBetween(drag.current.start, pointOn(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY)));
    }

    function endCrop(event: PointerEvent<HTMLDivElement>) {
        if (drag.current?.id !== event.pointerId) return;
        if (event.type === 'pointerup') {
            const next = cropBetween(drag.current.start, pointOn(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY));
            if (next.width >= 0.01 && next.height >= 0.01) setCropArea(next);
        }
        drag.current = null;
        setDraft(null);
    }

    function chooseForm(value: string) {
        const preset = formPresets.find((entry) => entry.id === value);
        if (!preset?.signature) {
            setFormPreset('');

            return;
        }
        setFormPreset(preset.id);
        setOptions({ ...options, preset: 'custom', width: String(preset.signature.width), height: String(preset.signature.height),
            limit: preset.signature.maxKB === null ? '' : String(preset.signature.maxKB), format: preset.signature.format });
    }

    function formatDimensions(wide: number, high: number) {
        return numbers.format(wide) + ' × ' + numbers.format(high) + ' ' + copy.px;
    }

    return (
        <ToolFrame title={copy.title} homeLabel={copy.home} width="max-w-6xl" fill>
            <PageTitle>{copy.title}</PageTitle>
            {shop && <p className="mt-1 font-medium text-blue-900">{locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn}</p>}
            <p className="mt-2 text-slate-700">{copy.privacy}</p>
            <ToolSteps chosen={!!source} />
            <div className="@container mt-5">
            <div className={'grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_28rem] ' + (source ? '@min-[84rem]:grid-cols-[minmax(0,1fr)_28rem_24rem]' : '')}>
                <section className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="signature-source">
                    <h2 id="signature-source" className="text-lg font-semibold">{copy.source}</h2>
                    <div className="flex flex-wrap gap-2">
                        <input id="signature-file" ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden
                            onChange={(event) => {
                                const file = event.currentTarget.files?.[0];
                                event.currentTarget.value = '';
                                if (file) void selectFile(file);
                            }} />
                        <button type="button" onClick={() => fileRef.current?.click()} className={primaryButton}><IconLabel icon="upload">{source ? copy.replace : copy.choose}</IconLabel></button>
                        {(source || loading) && <button type="button" onClick={clear} className={secondaryButton}><IconLabel icon="trash">{copy.clear}</IconLabel></button>}
                    </div>
                    {loading && <p role="status" className="font-medium text-blue-800">{copy.opening}</p>}
                    {error && <Notice tone="error">{copy[error]}</Notice>}
                    {!source ? <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-slate-700">{copy.empty}</p> : (
                        <>
                            <div className="rounded-xl border border-slate-200 bg-slate-100 p-4">
                                <div className="relative mx-auto cursor-crosshair touch-none select-none bg-white"
                                    style={{ width: 'min(100%, ' + Math.max(1, Math.round(source.width * 390 / source.height)) + 'px)',
                                        aspectRatio: source.width / source.height }}
                                    onPointerDown={(event) => {
                                        if (!event.isPrimary || event.button !== 0) return;
                                        drag.current = { id: event.pointerId, start: pointOn(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY) };
                                        event.currentTarget.setPointerCapture(event.pointerId);
                                    }}
                                    onPointerMove={moveCrop} onPointerUp={endCrop} onPointerCancel={endCrop} onLostPointerCapture={endCrop}>
                                    <canvas ref={previewRef} className="block size-full" role="img" aria-label={copy.source} />
                                    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
                                        <span className="absolute border-2 border-blue-700 shadow-[0_0_0_1000px_rgba(15,23,42,0.35)]"
                                            style={{ left: outline.x * 100 + '%', top: outline.y * 100 + '%',
                                                width: outline.width * 100 + '%', height: outline.height * 100 + '%' }} />
                                    </div>
                                </div>
                            </div>
                            <p className="text-sm text-slate-700">{copy.cropHint}</p>
                            <div className="flex flex-wrap gap-2">
                                <button type="button" onClick={trim} className={secondaryButton}><IconLabel icon="crop">{copy.trim}</IconLabel></button>
                                <button type="button" onClick={() => setCropArea(fullCrop)} className={secondaryButton}><IconLabel icon="restore">{copy.reset}</IconLabel></button>
                            </div>
                            <details className="border-t border-slate-200">
                                <summary className="min-h-11 cursor-pointer py-3 font-semibold text-blue-900"><IconLabel icon="sliders">{copy.manual}</IconLabel></summary>
                                <form onSubmit={manualCrop} className="space-y-3">
                                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                        {cropFields.map((field) => <label key={field} className="block text-sm font-medium">
                                            {copy[field]}
                                            <input id={'signature-' + field} inputMode="numeric" className={control} maxLength={3} value={manual[field]}
                                                onChange={(event) => setManual({ ...manual, [field]: event.target.value })} />
                                        </label>)}
                                    </div>
                                    <button type="submit" className={secondaryButton}><IconLabel icon="check">{copy.apply}</IconLabel></button>
                                </form>
                            </details>
                        </>
                    )}
                </section>
                <div className="min-w-0 space-y-5 @min-[84rem]:contents">
                    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" aria-labelledby="signature-settings">
                        <h2 className="text-lg font-semibold" id="signature-settings">{copy.settings}</h2>
                        <PanelTabs label={copy.settings} current={panel} onChange={setPanel}
                            tabs={[{ id: 'size', label: copy.sizeTab, icon: 'sliders' }, { id: 'file', label: copy.fileTab, icon: 'image' }]} />
                        <div id="panel-size" role="tabpanel" aria-labelledby="tab-size" hidden={panel !== 'size'} className="space-y-3">
                        <label className="block font-medium">{copy.formPreset}
                            <select id="signature-form-preset" className={control} value={formPreset} onChange={(event) => chooseForm(event.target.value)}>
                                <option value="">{copy.noForm}</option>
                                {presetGroups.map((group) => <optgroup key={group} label={form.groups[group]}>
                                    {presetsFor('signature').filter((entry) => entry.group === group).map((entry) => <option key={entry.id} value={entry.id}>{form.presets[entry.id]}</option>)}
                                </optgroup>)}
                            </select>
                        </label>
                        {formActive && <div className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm text-slate-800" data-preset-note>
                            <p>{form.sources[formPreset]}</p>
                            <p>{form.presetChecked}</p>
                        </div>}
                        {formPreset !== '' && <Notice tone="neutral" className="text-sm">{form.presetWarning}</Notice>}
                        <label className="block font-medium">{copy.size}
                            <select id="signature-preset" className={control} value={options.preset}
                                onChange={(event) => setOptions({ ...options, preset: event.target.value as Options['preset'] })}>
                                {Object.entries(signatureSizes).map(([key, size]) => <option value={key} key={key}>{formatDimensions(size.width, size.height)}</option>)}
                                <option value="custom">{copy.custom}</option>
                            </select>
                        </label>
                        {options.preset === 'custom' && <div className="grid grid-cols-2 gap-3">
                            {(['width', 'height'] as const).map((field) => <label key={field} className="block font-medium">
                                {copy[field]}
                                <input id={'signature-' + field} inputMode="numeric" maxLength={4} className={control} value={options[field]}
                                    aria-invalid={field === 'width' ? width === null : height === null}
                                    aria-describedby={validDimensions ? undefined : 'signature-dimension-error'}
                                    onChange={(event) => setOptions({ ...options, [field]: event.target.value })} />
                            </label>)}
                            {!validDimensions && <p id="signature-dimension-error" role="alert" className="col-span-2 text-sm text-red-800">{copy.dimensionError}</p>}
                        </div>}
                        </div>
                        <div id="panel-file" role="tabpanel" aria-labelledby="tab-file" hidden={panel !== 'file'} className="space-y-3">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <label className="block font-medium">{copy.format}
                                <select id="signature-format" className={control} value={options.format}
                                    onChange={(event) => setOptions({ ...options, format: event.target.value as SignatureFormat })}>
                                    <option value="image/jpeg">JPG</option>
                                    <option value="image/png">PNG</option>
                                </select>
                            </label>
                            <label className="block font-medium">{copy.limit}
                                <input id="signature-limit" className={control} inputMode="numeric" maxLength={4} value={options.limit}
                                    aria-invalid={!validLimit} aria-describedby={validLimit ? 'signature-limit-hint' : 'signature-limit-error'}
                                    onChange={(event) => setOptions({ ...options, limit: event.target.value })} />
                                {validLimit ? <span id="signature-limit-hint" className="mt-1 block text-sm font-normal text-slate-700">{copy.optionalLimit}</span>
                                    : <span id="signature-limit-error" role="alert" className="mt-1 block text-sm text-red-800">{copy.sizeError}</span>}
                            </label>
                        </div>
                        <label className="flex min-h-11 items-center gap-2">
                            <input id="signature-cleanup" type="checkbox" className="size-5 shrink-0 accent-blue-700"
                                checked={options.cleanup} onChange={(event) => setOptions({ ...options, cleanup: event.target.checked })} />{copy.cleanup}
                        </label>
                        {options.format === 'image/png' && <label className="flex min-h-11 items-center gap-2">
                            <input id="signature-transparent" type="checkbox" className="size-5 shrink-0 accent-blue-700"
                                checked={options.transparent} onChange={(event) => setOptions({ ...options, transparent: event.target.checked })} />{copy.transparent}
                        </label>}
                        <details className="border-t border-slate-200">
                            <summary className="min-h-11 cursor-pointer py-3 font-semibold text-blue-900"><IconLabel icon="sliders">{copy.advanced}</IconLabel></summary>
                            <label className="block font-medium" htmlFor="signature-dpi">{copy.dpi}</label>
                            <select id="signature-dpi" className={control} value={options.dpi} onChange={(event) => setOptions({ ...options, dpi: Number(event.target.value) })}>
                                {[72, 96, 150, 300, 600].map((dpi) => <option value={dpi} key={dpi}>{numbers.format(dpi)}</option>)}
                            </select>
                        </details>
                        </div>
                    </section>
                    {source && <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" aria-labelledby="signature-output">
                        <h2 className="text-lg font-semibold" id="signature-output">{copy.output}</h2>
                        {!validDimensions && panel !== 'size' && <p role="alert" className="text-sm text-red-800">{copy.dimensionError}</p>}
                        {!validLimit && panel !== 'file' && <p role="alert" className="text-sm text-red-800">{copy.sizeError}</p>}
                        {job && !ready && !failed && <p role="status" className="text-sm text-blue-800">{copy.preparing}</p>}
                        {failed && <div className="space-y-2">
                            <p role="alert" className="text-sm text-red-800">{copy.exportError}</p>
                            <button type="button" className={secondaryButton} onClick={() => setOptions({ ...options })}><IconLabel icon="rotate">{copy.retry}</IconLabel></button>
                        </div>}
                        {ready && (
                            <>
                                <div className="grid min-h-22 place-items-center rounded-lg border border-slate-200 bg-slate-100 p-3">
                                    <img src={ready.url} alt={copy.output} className="block max-h-56 max-w-full object-contain" />
                                </div>
                                <p id="signature-metrics" className="text-sm font-medium text-slate-800">
                                    {formatDimensions(ready.job.settings.width, ready.job.settings.height)} · {numbers.format(ready.blob.size / 1000)} KB · {numbers.format(ready.blob.size)} {copy.bytes}
                                </p>
                                {!ready.fits && <Notice tone="error" className="text-sm">{copy.overLimit}</Notice>}
                                {ready.fits && formActive && formTarget?.minKB != null && ready.blob.size < formTarget.minKB * 1000 && <Notice tone="neutral" className="text-sm">{form.underMin.replace('{min}', numbers.format(formTarget.minKB))}</Notice>}
                                {(ready.lowInk || ready.enlarged || (ready.quality !== null && ready.quality < 55)) && <ul className="space-y-1 text-sm text-slate-700">
                                    {ready.enlarged && <li>{copy.enlarged}</li>}
                                    {ready.lowInk && <li>{copy.faint}</li>}
                                    {ready.quality !== null && ready.quality < 55 && <li>{copy.lowQuality}</li>}
                                </ul>}
                            </>
                        )}
                        <button type="button" className={primaryButton} disabled={!ready?.fits || loading || draft !== null} onClick={() => {
                            if (!ready?.fits) return;
                            const { settings } = ready.job;
                            const extension = settings.format === 'image/png' ? 'png' : 'jpg';
                            downloadPhoto(ready.blob, 'signature-' + settings.width + 'x' + settings.height + '.' + extension);
                        }}><IconLabel icon="download">{copy.download}</IconLabel></button>
                    </section>}
                </div>
            </div>
            </div>
        </ToolFrame>
    );
}
