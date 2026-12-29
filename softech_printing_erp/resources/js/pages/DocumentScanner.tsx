import { usePage } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import { primaryButton, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import ToolFrame from '../layouts/ToolFrame';
import ToolSteps from '../layouts/ToolSteps';
import { PanelTabs } from '../layouts/page';
import { docx } from '../pdf/office';
import { canvasBlob } from '../photo/canvas';
import { downloadPhoto, imageDocumentPdf } from '../photo/exports';
import { papers } from '../photo/geometry';
import { useScanCamera } from '../scanner/camera';
import { scannerCopy } from '../scanner/copy';
import OcrPanel, { useTextReading } from '../scanner/OcrPanel';
import { pageLimit, useScanPages } from '../scanner/pages';
import { disposeScan, renderScan } from '../scanner/raster';
import ScanPreview, { scanButton, scanInput } from '../scanner/ScanPreview';
import { scanParagraphs } from '../scanner/word';
import { Notice, IconLabel } from '../layouts/ui';
import { askConfirm } from '../layouts/confirm';
import PageTitle from '../layouts/PageTitle';

export default function DocumentScanner({ shop, ocrBase }: { shop: { name_bn: string; name_en: string | null } | null; ocrBase: string }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = scannerCopy[locale];
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const scans = useScanPages();
    const camera = useScanCamera();
    const reading = useTextReading(ocrBase, scans.pages, scans.setText);
    const [copied, setCopied] = useState<{ text: string; ok: boolean } | null>(null);
    const [working, setWorking] = useState(false);
    const [panel, setPanel] = useState<'files' | 'text'>('files');
    const [notice, setNotice] = useState<'saved' | 'exportError' | null>(null);
    const input = useRef<HTMLInputElement>(null);
    const exportRequest = useRef(0);
    const { pages, page, loading } = scans;
    const disabled = loading || working;
    const hasText = pages.some((item) => item.text.trim());
    useDraftConfirmation(pages.length > 0 || camera.open, copy.leave);
    const pageLabel = (index: number) => copy.page + ' ' + numbers.format(index + 1);

    useEffect(() => {
        const stopExport = () => {
            exportRequest.current++;
            setWorking(false);
            setNotice(null);
        };
        window.addEventListener('pagehide', stopExport);
        return () => {
            exportRequest.current++;
            window.removeEventListener('pagehide', stopExport);
        };
    }, []);

    async function clear() {
        if (pages.length && !(await askConfirm(copy.clearAsk, { danger: true }))) return;
        exportRequest.current++;
        reading.cancel();
        scans.clear();
        camera.stop();
        setWorking(false);
        setNotice(null);
    }

    function capture() {
        const frame = camera.capture();
        if (frame) void scans.add([frame]).finally(() => disposeScan(frame));
    }

    async function pdf() {
        if (!pages.length || disabled) return;
        const request = ++exportRequest.current;
        setWorking(true);
        setNotice(null);
        try {
            const paper = papers.a4;
            const margin = 10;
            const pdfPages = [];
            for (const item of pages) {
                if (request !== exportRequest.current) return;
                const canvas = document.createElement('canvas');
                renderScan(canvas, item.source, item.edits, 2400);
                const size = { width: canvas.width, height: canvas.height };
                const scale = Math.min((paper.width - 2 * margin) / size.width, (paper.height - 2 * margin) / size.height);
                const width = size.width * scale;
                const height = size.height * scale;
                const image = await canvasBlob(canvas, 'image/jpeg', 0.94);
                disposeScan(canvas);
                const jpeg = await image.arrayBuffer();
                pdfPages.push({ paper, images: [{ jpeg, size, boxes: [
                    { x: (paper.width - width) / 2, y: (paper.height - height) / 2, width, height },
                ] }] });
            }
            if (request !== exportRequest.current) return;
            downloadPhoto(imageDocumentPdf(pdfPages), 'document-scan-a4.pdf');
            setNotice('saved');
        } catch {
            if (request === exportRequest.current) setNotice('exportError');
        } finally {
            if (request === exportRequest.current) setWorking(false);
        }
    }

    async function copyText(text: string) {
        try {
            await navigator.clipboard.writeText(text);
            setCopied({ text, ok: true });
        } catch {
            setCopied({ text, ok: false });
        }
    }

    function textFile() {
        const entries = pages.flatMap((item, index) => item.text.trim() ? [pageLabel(index) + '\n' + item.text.trim()] : []);
        if (!entries.length) return;
        downloadPhoto(new Blob([entries.join('\n\n') + '\n'], { type: 'text/plain;charset=utf-8' }), 'document-text.txt');
        setNotice('saved');
    }

    function wordFile() {
        const sheets = scanParagraphs(pages.map((item) => item.text));
        if (!sheets.length) return;
        try {
            downloadPhoto(new Blob([docx(sheets)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), 'document-text.docx');
            setNotice('saved');
        } catch {
            setNotice('exportError');
        }
    }

    return (
        <ToolFrame title={copy.title} homeLabel={copy.home} width="max-w-6xl" fill>
            <PageTitle>{copy.title}</PageTitle>
            {shop && <p className="mt-1 font-medium text-blue-900">{locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn}</p>}
            <p className="mt-2 text-slate-700">{copy.privacy}</p>
            <ToolSteps chosen={pages.length > 0} />
            <section className="mt-5 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                <input id="scan-files" ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" hidden
                    onChange={(event) => {
                        const files = Array.from(event.currentTarget.files ?? []);
                        event.currentTarget.value = '';
                        if (files.length) {
                            setNotice(null);
                            void scans.add(files);
                        }
                    }} />
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={primaryButton} disabled={disabled || pages.length >= pageLimit} onClick={() => input.current?.click()}><IconLabel icon="upload">{copy.add}</IconLabel></button>
                    <button type="button" className={scanButton} disabled={working || (!camera.open && (camera.starting || pages.length >= pageLimit))}
                        onClick={() => camera.open ? camera.stop() : void camera.start()}><IconLabel icon={camera.open ? 'close' : 'camera'}>{camera.open ? copy.closeCamera : copy.openCamera}</IconLabel></button>
                    {(pages.length > 0 || loading) && <button type="button" className={scanButton} onClick={clear}><IconLabel icon="trash">{copy.clear}</IconLabel></button>}
                </div>
                {camera.open && <div className="space-y-3">
                    <div className="grid place-items-center rounded-xl bg-slate-900 p-3">
                        <video ref={camera.video} aria-label={copy.camera} autoPlay playsInline muted
                            onLoadedData={() => camera.setReady(true)} className="max-h-88 max-w-full rounded-lg" />
                    </div>
                    <button type="button" className={primaryButton} disabled={disabled || !camera.ready || pages.length >= pageLimit} onClick={capture}><IconLabel icon="camera">{copy.capture}</IconLabel></button>
                </div>}
                {!pages.length && !loading && !camera.open && <p className="text-slate-700">{copy.empty}</p>}
                {pages.length >= pageLimit && !scans.error && <p className="text-sm text-slate-700">{copy.pageLimit}</p>}
                {loading && <p role="status" className="font-medium text-blue-800">{copy.opening}</p>}
                {scans.error && <Notice tone="error">{copy[scans.error]}</Notice>}
                {camera.failed && <Notice tone="error">{copy.cameraError}</Notice>}
            </section>
            {page && <div className="mt-5 grid items-start gap-5 lg:grid-cols-[14rem_minmax(0,1fr)]">
                <aside className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-4" aria-labelledby="scan-pages-title">
                    <h2 id="scan-pages-title" className="text-lg font-semibold">{copy.pages} · {numbers.format(pages.length)}</h2>
                    <ol className="space-y-3">
                        {pages.map((item, index) => <li className="space-y-2 rounded-xl border border-slate-200 p-2" key={item.id}>
                            <button type="button" aria-current={page.id === item.id ? 'true' : undefined} onClick={() => scans.select(item.id)}
                                className="min-h-11 w-full rounded-lg px-3 text-left font-semibold text-slate-900 hover:bg-slate-50 aria-current:bg-blue-50 aria-current:text-blue-950"><IconLabel icon="file">
                                {pageLabel(index)}
                            </IconLabel></button>
                            <div className="flex flex-wrap gap-2">
                                {index > 0 && <button type="button" className={scanButton + ' text-sm'} disabled={disabled}
                                    aria-label={copy.up + ' · ' + pageLabel(index)} onClick={() => scans.reorder(item.id, -1)}><IconLabel icon="up">{copy.up}</IconLabel></button>}
                                {index + 1 < pages.length && <button type="button" className={scanButton + ' text-sm'} disabled={disabled}
                                    aria-label={copy.down + ' · ' + pageLabel(index)} onClick={() => scans.reorder(item.id, 1)}><IconLabel icon="down">{copy.down}</IconLabel></button>}
                            </div>
                        </li>)}
                    </ol>
                </aside>
                <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_30rem]">
                    <ScanPreview key={page.id} page={page} edit={(edits) => scans.edit(page.id, edits)} copy={copy}
                        number={numbers} disabled={disabled} checkBlank={() => scans.checkBlank(page.id)} />
                    <div className="min-w-0 space-y-3">
                        <PanelTabs label={copy.output} current={panel} onChange={setPanel}
                            tabs={[{ id: 'files', label: copy.output, icon: 'download' }, { id: 'text', label: copy.text, icon: 'file' }]} />
                        <div id="panel-text" role="tabpanel" aria-labelledby="tab-text" hidden={panel !== 'text'}>
                        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                            <label htmlFor="scan-text" className="block text-lg font-semibold">{copy.text}</label>
                            <p id="scan-text-hint" className="text-sm text-slate-700">{copy.textHint}</p>
                            <OcrPanel page={page} reading={reading} copy={copy} number={numbers} disabled={disabled}
                                pageName={(id) => pageLabel(pages.findIndex((item) => item.id === id))} />
                            <textarea id="scan-text" readOnly={reading.job?.pageId === page.id} value={page.text} onChange={(event) => scans.setText(page.id, event.target.value)}
                                aria-describedby="scan-text-hint" rows={9} placeholder={copy.textPlaceholder} className={scanInput + ' py-3'} />
                            <div className="flex flex-wrap items-center gap-2">
                                <button type="button" className={scanButton} disabled={!page.text.trim()} onClick={() => void copyText(page.text)}><IconLabel icon="copy">{copy.copy}</IconLabel></button>
                                <button type="button" className={scanButton} disabled={disabled} onClick={() => void askConfirm(copy.removeAsk, { danger: true }).then((yes) => yes && scans.remove(page.id))}><IconLabel icon="trash">{copy.remove}</IconLabel></button>
                                <span role="status" className={'text-sm font-medium ' + (copied?.ok === false ? 'text-red-800' : 'text-emerald-800')}>
                                    {copied?.text === page.text ? (copied.ok ? copy.copied : copy.copyFailed) : ''}
                                </span>
                            </div>
                        </section>
                        </div>
                        <div id="panel-files" role="tabpanel" aria-labelledby="tab-files" hidden={panel !== 'files'}>
                        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5" aria-labelledby="scan-output">
                            <h2 id="scan-output" className="sr-only">{copy.output}</h2>
                            <div className="flex flex-wrap gap-2">
                                <button type="button" className={primaryButton} disabled={disabled} onClick={() => void pdf()}><IconLabel icon="download">{copy.pdf}</IconLabel></button>
                                <button type="button" className={scanButton} disabled={!hasText} onClick={textFile}><IconLabel icon="download">{copy.txt}</IconLabel></button>
                                <button type="button" className={scanButton} disabled={!hasText} onClick={wordFile}><IconLabel icon="download">{copy.word}</IconLabel></button>
                            </div>
                            {working && <p role="status" className="text-sm font-medium text-blue-800">{copy.exporting}</p>}
                            {notice && <p role={notice === 'exportError' ? 'alert' : 'status'} className={notice === 'exportError' ? 'text-red-800' : 'text-emerald-800'}>{copy[notice]}</p>}
                        </section>
                        </div>
                    </div>
                </div>
            </div>}
        </ToolFrame>
    );
}
