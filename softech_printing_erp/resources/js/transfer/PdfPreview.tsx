import { usePage } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import type { SharedProps } from '../layouts/AccountLayout';
import { transferCopy } from '../layouts/TransferCopy';
import { transferButton } from '../layouts/TransferLayout';
import { Dialog, IconLabel } from '../layouts/ui';
import { openPdfPreview, PreviewError, type PdfPreviewFile, type PreviewFailure } from './drawPdf';
import { PREVIEW_PAGE_LIMIT } from './previewLimits';

const turnButton = transferButton + ' aria-disabled:opacity-50';

/** A received PDF, one page at a time, in a dialog. Give it a `key` per file so that each file starts afresh. */
export default function PdfPreview({ name, url, downloadUrl, onClose }: {
    name: string; url: string; downloadUrl: string; onClose: () => void;
}) {
    const { locale } = usePage<SharedProps>().props;
    const copy = transferCopy[locale];
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const closeButton = useRef<HTMLButtonElement>(null);
    const sheet = useRef<HTMLDivElement>(null);
    const [pdf, setPdf] = useState<PdfPreviewFile | null>(null);
    const [page, setPage] = useState(1);
    const [drawn, setDrawn] = useState(0);
    const [failure, setFailure] = useState<PreviewFailure | null>(null);
    const shown = Math.min(pdf?.pages ?? 0, PREVIEW_PAGE_LIMIT);
    const busy = failure === null && drawn !== page;

    useEffect(() => {
        const controller = new AbortController();
        openPdfPreview(url, controller.signal).then(
            (opened) => {
                if (!controller.signal.aborted) setPdf(opened);
            },
            (error: unknown) => {
                if (!controller.signal.aborted) setFailure(error instanceof PreviewError ? error.code : 'failed');
            },
        );

        return () => controller.abort();
    }, [url]);

    useEffect(() => {
        const place = sheet.current;
        if (!pdf || !place) return;
        let current = true;
        pdf.draw(page, place.clientWidth).then(
            (canvas) => {
                if (!current) return;
                canvas.className = 'block h-auto w-full bg-white shadow';
                canvas.setAttribute('role', 'img');
                canvas.setAttribute('aria-label', `${name} · ${copy.page} ${numbers.format(page)}`);
                place.replaceChildren(canvas);
                setDrawn(page);
            },
            () => {
                if (current) setFailure('failed');
            },
        );

        return () => {
            current = false;
        };
    }, [pdf, page]);

    function turn(to: number) {
        if (!busy && to >= 1 && to <= shown) setPage(to);
    }

    return (
        <Dialog wide labelledBy="pdf-preview-title" initialFocus={closeButton} onClose={onClose}>
            <div className="space-y-3 p-3 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                    <h2 id="pdf-preview-title" className="min-w-0 wrap-anywhere font-semibold"><bdi>{name}</bdi></h2>
                    <button ref={closeButton} type="button" className={transferButton + ' shrink-0'} onClick={onClose}><IconLabel icon="close">{copy.closePreview}</IconLabel></button>
                </div>

                {failure && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-amber-950">{failure === 'password' ? copy.pdfPassword : copy.pdfFailed}</p>}
                {busy && <p role="status" className="text-slate-700">{copy.pdfLoading}</p>}
                <div className={'max-h-[60dvh] overflow-auto rounded-lg bg-slate-100 p-2' + (failure ? ' hidden' : '')} aria-busy={busy} tabIndex={0}>
                    <div ref={sheet} />
                </div>

                {pdf && !failure && <div className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[auto_1fr_auto]">
                    <button type="button" className={turnButton} aria-disabled={busy || page === 1} onClick={() => turn(page - 1)}><IconLabel icon="back">{copy.previousPage}</IconLabel></button>
                    <p aria-live="polite" className="order-first col-span-2 text-center font-semibold tabular-nums sm:order-none sm:col-span-1">{copy.page} {numbers.format(page)} / {numbers.format(shown)}</p>
                    <button type="button" className={turnButton} aria-disabled={busy || page === shown} onClick={() => turn(page + 1)}><IconLabel icon="forward">{copy.nextPage}</IconLabel></button>
                </div>}
                {pdf && pdf.pages > shown && <p className="text-sm font-semibold text-amber-950">
                    {copy.pdfCap.replace(':shown', numbers.format(shown)).replace(':total', numbers.format(pdf.pages))}
                </p>}
                <p className="text-sm text-slate-600">{copy.pdfNote}</p>
                <a href={downloadUrl} className={transferButton}><IconLabel icon="download">{copy.download}</IconLabel></a>
            </div>
        </Dialog>
    );
}
