import { Link, router, useForm, usePage, usePoll } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import { textLink } from '../layouts/chrome';
import DataTable, { type Column } from '../layouts/DataTable';
import Pagination, { type Page } from '../layouts/Pagination';
import { transferCopy } from '../layouts/TransferCopy';
import TransferLayout, { transferButton, type TransferShop } from '../layouts/TransferLayout';
import { askConfirm } from '../layouts/confirm';
import useQrImage from '../layouts/useQrImage';
import { chipLink, StatusBadge, IconLabel } from '../layouts/ui';
import CounterPanel, { type Counters } from '../transfer/CounterPanel';
import PdfPreview from '../transfer/PdfPreview';

type Issued = { id: number; url: string; pin: string; expiresAt: string };
type Session = { id: number; state: 'active' | 'expired' | 'revoked'; expiresAt: string; received: number; maxFiles: number; revokeUrl: string };
type ReceivedFile = { id: number; name: string; bytes: number; expiresAt: string; downloadUrl: string; previewUrl: string | null; previewKind: 'image' | 'pdf' | null; jobUrl: string | null; counter: boolean; counterName: string | null; sender: string | null; mobile: string | null; unscanned: boolean };
type Props = {
    shop: TransferShop; createUrl: string; issued: Issued | null;
    studioUrl: string; available: boolean; scanning: boolean; counters: Counters; selectedCounter: number | null; sessions: Session[]; files: Page<ReceivedFile>;
};

const refresh = { only: ['counters', 'sessions', 'files', 'available'] };

function IssuedLink({ issued }: { issued: Issued }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = transferCopy[locale];
    const qrUrl = useQrImage(issued.url);
    const [notice, setNotice] = useState<'copied' | 'copyError' | null>(null);

    return (
        <section className="grid items-start gap-4 rounded-xl border border-blue-200 bg-blue-50 p-4 sm:grid-cols-[auto_1fr]">
            {qrUrl && <div className="space-y-2">
                <img src={qrUrl} alt={copy.qr} className="size-40 rounded border border-blue-200 bg-white [image-rendering:pixelated]" />
                <a href={qrUrl} download="file-upload-qr.png" className={transferButton}><IconLabel icon="download">{copy.saveQr}</IconLabel></a>
            </div>}
            <div className="min-w-0 space-y-3">
                <p className="text-slate-800">{copy.share}</p>
                <label htmlFor="share-url" className="block text-sm font-semibold">{copy.link}</label>
                <input id="share-url" readOnly value={issued.url} dir="ltr" onFocus={(event) => event.currentTarget.select()}
                    className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm" />
                <button type="button" className={transferButton} onClick={async () => {
                    try {
                        await navigator.clipboard.writeText(issued.url);
                        setNotice('copied');
                    } catch {
                        setNotice('copyError');
                    }
                }}><IconLabel icon="copy">{copy.copyLink}</IconLabel></button>
                {notice && <p role="status" className="text-sm text-slate-700">{copy[notice]}</p>}
                <p className="font-semibold">{copy.pin} <span dir="ltr" className="ms-2 font-mono tabular-nums">{issued.pin}</span></p>
            </div>
        </section>
    );
}

export default function TransferStudio({ shop, createUrl, studioUrl, issued, available, scanning, counters, selectedCounter, sessions, files }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = transferCopy[locale];
    const localeName = locale === 'bn' ? 'bn-BD' : 'en-BD';
    const numbers = new Intl.NumberFormat(localeName, { maximumFractionDigits: 1 });
    const dates = new Intl.DateTimeFormat(localeName, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' });
    const [latest, setLatest] = useState(issued);
    const [preview, setPreview] = useState<number | null>(null);
    // The whole file is kept, so an open PDF stays when new uploads move it to another page of the list.
    const [pdf, setPdf] = useState<ReceivedFile | null>(null);
    const form = useForm({});
    const poll = usePoll(8000, refresh, { background: 'pause' });

    useEffect(() => {
        if (issued) setLatest(issued);
    }, [issued]);

    const visibleLink = latest && sessions.some((session) => session.id === latest.id && session.state === 'active') ? latest : null;

    function mutate(url: string, data: Record<string, string | boolean> = {}, done?: () => void) {
        poll.stop();
        form.transform(() => data);
        form.post(url, { preserveScroll: true, onSuccess: () => done?.(), onFinish: () => poll.start() });
    }

    const words = locale === 'bn' ? { file: 'ফাইল', size: 'আকার', action: 'করণীয়' } : { file: 'File', size: 'Size', action: 'Action' };
    const columns: Column<ReceivedFile>[] = [
        {
            id: 'name', header: words.file,
            cell: (file) => <>
                <span className="block wrap-anywhere font-semibold"><bdi>{file.name}</bdi></span>
                {file.unscanned && <StatusBadge tone="warning" className="mt-1">{copy.unscanned}</StatusBadge>}
                {file.counter &&<span className="mt-1 block space-y-1">
                    <StatusBadge tone="info">{file.counterName ?? copy.counterBadge}</StatusBadge>
                    {file.sender && <span className="block wrap-anywhere text-sm font-normal">{copy.sentBy}: <bdi>{file.sender}</bdi></span>}
                    {file.mobile && <a href={`tel:${file.mobile}`} dir="ltr" className={textLink}><IconLabel icon="phone">{file.mobile}</IconLabel></a>}
                </span>}
                {preview === file.id && file.previewKind === 'image' && file.previewUrl && <img src={file.previewUrl} alt={file.name}
                    referrerPolicy="no-referrer" className="mt-2 block h-auto max-h-80 max-w-full rounded-lg object-contain" />}
            </>,
        },
        { id: 'size', header: words.size, cell: (file) => <span className="whitespace-nowrap">{numbers.format(file.bytes / 1024)} KB</span> },
        { id: 'keep', header: copy.retention, cell: (file) => dates.format(new Date(file.expiresAt)) },
        {
            id: 'action', header: words.action, end: true,
            cell: (file) => <span className="inline-flex flex-wrap justify-end gap-2">
                {file.previewKind === 'image' && <button type="button" aria-expanded={preview === file.id} className={transferButton}
                    onClick={() => setPreview(preview === file.id ? null : file.id)}><IconLabel icon={preview === file.id ? 'eyeOff' : 'eye'}>
                    {preview === file.id ? copy.hidePreview : copy.preview}
                </IconLabel></button>}
                {file.previewKind === 'pdf' && <button type="button" aria-haspopup="dialog" className={transferButton}
                    onClick={() => setPdf(file)}><IconLabel icon="eye">{copy.showPdf}</IconLabel></button>}
                <a href={file.downloadUrl} className={transferButton}><IconLabel icon="download">{copy.download}</IconLabel></a>
                {file.jobUrl && <Link href={file.jobUrl} className={transferButton}><IconLabel icon="clipboard">{copy.useForJob}</IconLabel></Link>}
            </span>,
        },
    ];

    return (
        <TransferLayout shop={shop} studio>
            <div className="flex flex-wrap gap-2">
                <button type="button" className={primaryButton} disabled={form.processing || !available} onClick={() => mutate(createUrl)}><IconLabel icon="plus">
                    {copy.create}
                </IconLabel></button>
                <button type="button" className={transferButton} disabled={form.processing} onClick={() => router.reload(refresh)}><IconLabel icon="rotate">{copy.refresh}</IconLabel></button>
            </div>
            {!available && <p role="status" className="rounded-lg bg-amber-50 p-3 text-amber-950">{copy.studioUnavailable}</p>}
            {!scanning && <p role="status" className="rounded-lg bg-amber-50 p-3 text-amber-950">{copy.scanOff}</p>}
            {visibleLink && <IssuedLink key={visibleLink.id} issued={visibleLink} />}
            <CounterPanel counters={counters} busy={form.processing} error={(form.errors as Record<string, string | undefined>).name}
                limitError={(form.errors as Record<string, string | undefined>).auto_max_pages}
                onAction={mutate} onOpenName={() => form.clearErrors()} />
            {pdf?.previewUrl && <PdfPreview key={pdf.id} name={pdf.name} url={pdf.previewUrl} downloadUrl={pdf.downloadUrl} onClose={() => setPdf(null)} />}

            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                <h2 className="text-lg font-semibold">{copy.recent}</h2>
                {counters.list.length > 1 && <nav aria-label={copy.filterByCounter} className="flex flex-wrap gap-2">
                    <Link href={studioUrl} preserveScroll preserveState className={chipLink}
                        aria-current={selectedCounter === null ? 'true' : undefined}><IconLabel icon="list">{copy.allFiles}</IconLabel></Link>
                    {counters.list.map((counter) => <Link key={counter.id} href={counter.filterUrl} preserveScroll preserveState className={chipLink}
                        aria-current={selectedCounter === counter.id ? 'true' : undefined}><bdi>{counter.name}</bdi></Link>)}
                </nav>}
                {files.data.length === 0 ? <p className="text-slate-600">{copy.noFiles}</p>
                    : <DataTable caption={copy.recent} columns={columns} rows={files.data} rowKey={(file) => file.id} />}
                <Pagination page={files} locale={locale} />
            </section>

            <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                <h2 className="text-lg font-semibold">{copy.links}</h2>
                {sessions.length === 0 ? <p className="text-slate-600">{copy.noLinks}</p> : (
                    <ul className="divide-y divide-slate-200">
                        {sessions.map((session) => <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                            <div>
                                <p className="font-semibold">{copy[session.state]} · {copy.uploaded} {numbers.format(session.received)} / {numbers.format(session.maxFiles)}</p>
                                <p className="text-sm text-slate-600">{copy.expires} {dates.format(new Date(session.expiresAt))}</p>
                            </div>
                            {session.state === 'active' && <button type="button" className={transferButton} disabled={form.processing} onClick={() => void askConfirm(copy.revokeAsk, { danger: true }).then((yes) => yes && mutate(session.revokeUrl))}><IconLabel icon="ban">{copy.revoke}</IconLabel></button>}
                        </li>)}
                    </ul>
                )}
            </section>
        </TransferLayout>
    );
}
