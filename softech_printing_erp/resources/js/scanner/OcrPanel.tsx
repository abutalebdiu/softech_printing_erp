import { useEffect, useRef, useState } from 'react';
import { askConfirm } from '../layouts/confirm';
import { canvasBlob } from '../photo/canvas';
import { scannerCopy } from './copy';
import { readPageText, type OcrLanguage, type OcrStage } from './ocr';
import type { ScanPage } from './pages';
import { disposeScan, renderScan } from './raster';
import { scanButton, scanInput } from './ScanPreview';
import { IconLabel } from '../layouts/ui';

type Outcome = 'ocrDone' | 'ocrPoor' | 'ocrEmpty' | 'ocrFailed';
type Run = { cancelled: boolean; stop?: () => void };
/** Below this mean confidence (0 to 100) the person is warned that much of the reading is likely wrong. */
const poorConfidence = 65;

/** One reading at a time. It belongs to the page it started on, whichever page is shown meanwhile. */
export function useTextReading(base: string, pages: ScanPage[], setText: (id: number, text: string) => void) {
    const run = useRef<Run | null>(null);
    const [job, setJob] = useState<{ pageId: number; stage: OcrStage; progress: number } | null>(null);
    const [outcome, setOutcome] = useState<{ pageId: number; kind: Outcome } | null>(null);

    function cancel() {
        if (run.current) {
            run.current.cancelled = true;
            run.current.stop?.();
            run.current = null;
        }
        setJob(null);
        setOutcome(null);
    }

    useEffect(() => {
        window.addEventListener('pagehide', cancel);
        return () => {
            window.removeEventListener('pagehide', cancel);
            cancel();
        };
    }, []);

    useEffect(() => {
        if (job && !pages.some((page) => page.id === job.pageId)) cancel();
    }, [pages, job]);

    async function start(page: ScanPage, language: OcrLanguage) {
        if (run.current) return;
        const current: Run = { cancelled: false };
        run.current = current;
        const pageId = page.id;
        setOutcome(null);
        setJob({ pageId, stage: 'preparing', progress: 0 });
        try {
            const canvas = document.createElement('canvas');
            let image: Blob;
            try {
                renderScan(canvas, page.source, page.edits, 2000);
                image = await canvasBlob(canvas, 'image/png', 1);
            } finally {
                disposeScan(canvas);
            }
            if (current.cancelled) return;
            const reading = readPageText(image, language, base, (stage, progress) => {
                if (!current.cancelled) setJob({ pageId, stage, progress });
            });
            current.stop = reading.cancel;
            const result = await reading.result;
            if (current.cancelled || !result) return;
            if (result.text) setText(pageId, result.text);
            setOutcome({ pageId, kind: !result.text ? 'ocrEmpty' : result.confidence < poorConfidence ? 'ocrPoor' : 'ocrDone' });
        } catch {
            if (!current.cancelled) setOutcome({ pageId, kind: 'ocrFailed' });
        }
        if (run.current === current) {
            run.current = null;
            setJob(null);
        }
    }

    return { job, outcome, start, cancel };
}

export default function OcrPanel({ page, pageName, reading, copy, number, disabled }: {
    page: ScanPage;
    pageName: (id: number) => string;
    reading: ReturnType<typeof useTextReading>;
    copy: typeof scannerCopy.en;
    number: Intl.NumberFormat;
    disabled: boolean;
}) {
    const [language, setLanguage] = useState<OcrLanguage>('both');
    const { job, outcome } = reading;
    const kind = outcome?.pageId === page.id ? outcome.kind : null;

    async function start() {
        if (page.text.trim() && !(await askConfirm(copy.ocrReplace))) return;
        void reading.start(page, language);
    }

    return (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p id="scan-ocr-hint" className="text-sm text-slate-700">{copy.ocrHint}</p>
            <div className="flex flex-wrap items-end gap-2">
                <label className="text-sm font-medium">{copy.ocrLanguage}
                    <select id="scan-ocr-language" value={language} disabled={job !== null} className={scanInput + ' block'}
                        onChange={(event) => setLanguage(event.target.value as OcrLanguage)}>
                        <option value="both">{copy.ocrBoth}</option>
                        <option value="ben">{copy.ocrBangla}</option>
                        <option value="eng">{copy.ocrEnglish}</option>
                    </select>
                </label>
                {job === null
                    ? <button type="button" className={scanButton} disabled={disabled} aria-describedby="scan-ocr-hint" onClick={() => void start()}><IconLabel icon="scan">{copy.ocrRead}</IconLabel></button>
                    : <button type="button" className={scanButton} onClick={reading.cancel}><IconLabel icon="close">{copy.ocrCancel}</IconLabel></button>}
            </div>
            {job && <div className="space-y-1 text-sm font-medium text-blue-800">
                <p role="status">{pageName(job.pageId)} · {job.stage === 'reading' ? copy.ocrReading : copy.ocrPreparing}</p>
                {job.stage === 'reading'
                    ? <p className="flex items-center gap-2">
                        <progress aria-label={copy.ocrReading} max={1} value={job.progress} className="h-2 w-full accent-blue-700" />
                        <span>{number.format(Math.round(job.progress * 100))}%</span>
                    </p>
                    : <progress aria-label={copy.ocrPreparing} className="h-2 w-full accent-blue-700" />}
            </div>}
            {kind && <p role={kind === 'ocrDone' ? 'status' : 'alert'}
                className={'text-sm font-medium ' + (kind === 'ocrDone' ? 'text-emerald-800' : kind === 'ocrFailed' ? 'text-red-800' : 'text-amber-900')}>{copy[kind]}</p>}
        </div>
    );
}
