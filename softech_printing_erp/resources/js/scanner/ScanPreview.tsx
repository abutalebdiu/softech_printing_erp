import { useEffect, useRef, useState, type FormEvent } from 'react';
import { integerIn } from '../signature/raster';
import { scannerCopy } from './copy';
import type { ScanPage } from './pages';
import { renderScan, scanDefaults, suggestScanCrop, type ScanEdits } from './raster';
import { IconLabel } from '../layouts/ui';

type Copy = typeof scannerCopy.en;
type CropValues = Record<'x' | 'y' | 'width' | 'height', string>;
const cropFields = ['x', 'y', 'width', 'height'] as const;
function cropValues({ crop }: ScanEdits): CropValues {
    const x = Math.round(crop.x * 100);
    const y = Math.round(crop.y * 100);
    return {
        x: String(x), y: String(y),
        width: String(Math.round((crop.x + crop.width) * 100) - x),
        height: String(Math.round((crop.y + crop.height) * 100) - y),
    };
}

export const scanButton = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-800 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';
export const scanInput = 'mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-950';

export default function ScanPreview({ page, edit, copy, number, disabled, checkBlank }: {
    page: ScanPage;
    edit: (changes: Partial<ScanEdits>) => void;
    copy: Copy;
    number: Intl.NumberFormat;
    disabled: boolean;
    checkBlank: () => boolean;
}) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const [crop, setCrop] = useState(() => cropValues(page.edits));
    const [notice, setNotice] = useState<'noCrop' | 'invalidCrop' | 'hasContent' | null>(null);
    const [previewFailed, setPreviewFailed] = useState(false);
    const { source, edits } = page;

    useEffect(() => {
        if (!canvas.current) return;
        try {
            renderScan(canvas.current, source, edits, 760);
            setPreviewFailed(false);
        } catch {
            setPreviewFailed(true);
        }
    }, [source, edits]);

    function change(options: Partial<ScanEdits>) {
        setNotice(null);
        edit(options);
        if (options.crop) setCrop(cropValues({ ...edits, crop: options.crop }));
    }

    function automaticCrop() {
        const suggestion = suggestScanCrop(source);
        if (suggestion) change({ crop: suggestion });
        else setNotice('noCrop');
    }

    function applyCrop(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const [x, y, width, height] = cropFields.map((field) => integerIn(crop[field], 0, 100));
        if (x === null || y === null || width === null || height === null || width < 10 || height < 10 || x + width > 100 || y + height > 100) {
            setNotice('invalidCrop');
            return;
        }
        change({ crop: { x: x / 100, y: y / 100, width: width / 100, height: height / 100 } });
    }

    return (
        <section className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" aria-labelledby="scan-preview-title">
            <h2 id="scan-preview-title" className="text-lg font-semibold">{copy.preview}</h2>
            <div className="grid min-h-48 place-items-center rounded-xl border border-slate-200 bg-slate-100 p-4">
                <canvas ref={canvas} aria-label={copy.preview} role="img" className="max-h-100 max-w-full bg-white shadow-sm object-contain" />
            </div>
            {previewFailed && <p role="alert" className="text-sm text-red-800">{copy.previewError}</p>}
            {page.possibleBlank && <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">{copy.blank}</p>}
            {notice && <p role={notice === 'hasContent' ? 'status' : 'alert'} className="text-sm text-slate-800">{copy[notice]}</p>}
            <fieldset disabled={disabled} className="min-w-0 space-y-3">
                <legend className="mb-2 font-semibold">{copy.adjust}</legend>
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={scanButton} onClick={automaticCrop}><IconLabel icon="crop">{copy.crop}</IconLabel></button>
                    <button type="button" className={scanButton} onClick={() => change({ rotation: (edits.rotation + 90) % 360 })}><IconLabel icon="rotate">{copy.rotate}</IconLabel></button>
                    <button type="button" className={scanButton} onClick={() => change(scanDefaults)}><IconLabel icon="restore">{copy.reset}</IconLabel></button>
                </div>
                <div className="grid gap-x-5 sm:grid-cols-2">
                    <label className="block text-sm font-medium">
                        {copy.deskew} · {number.format(edits.deskew)}°
                        <input id="scan-deskew" type="range" min={-15} max={15} step={0.5} value={edits.deskew}
                            className="block min-h-11 w-full accent-blue-700" onChange={(event) => change({ deskew: Number(event.target.value) })} />
                    </label>
                    <label className="block text-sm font-medium">
                        {copy.contrast} · {number.format(edits.contrast)}%
                        <input id="scan-contrast" type="range" min={70} max={180} value={edits.contrast}
                            className="block min-h-11 w-full accent-blue-700" onChange={(event) => change({ contrast: Number(event.target.value) })} />
                    </label>
                </div>
                <div className="flex flex-wrap gap-x-5">
                    {(['grayscale', 'shadows'] as const).map((option) => <label className="flex min-h-11 items-center gap-2 text-sm font-medium" key={option}>
                        <input id={'scan-' + option} type="checkbox" checked={edits[option]} className="size-5 accent-blue-700"
                            onChange={(event) => change({ [option]: event.target.checked })} />{copy[option]}
                    </label>)}
                </div>
                <button type="button" className={scanButton} onClick={() => setNotice(checkBlank() ? null : 'hasContent')}><IconLabel icon="search">{copy.checkBlank}</IconLabel></button>
                <details className="border-t border-slate-200">
                    <summary className="min-h-11 cursor-pointer py-3 font-semibold text-blue-900"><IconLabel icon="sliders">{copy.cropManual}</IconLabel></summary>
                    <form onSubmit={applyCrop} className="space-y-3">
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            {cropFields.map((field) => <label className="text-sm font-medium" key={field}>{copy[field]}
                                <input id={'scan-crop-' + field} inputMode="numeric" className={scanInput} maxLength={3}
                                    value={crop[field]} onChange={(event) => setCrop({ ...crop, [field]: event.target.value })} />
                            </label>)}
                        </div>
                        <button type="submit" className={scanButton}><IconLabel icon="check">{copy.cropApply}</IconLabel></button>
                    </form>
                </details>
            </fieldset>
        </section>
    );
}
