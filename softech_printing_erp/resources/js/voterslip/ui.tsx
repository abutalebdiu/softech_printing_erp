import { Link, useHttp, usePage } from '@inertiajs/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { SharedProps } from '../layouts/chrome';
import { FileLink } from '../layouts/page';
import { PageHeader } from '../layouts/PageTitle';
import ShopLayout from '../layouts/ShopLayout';
import { Button, buttonClass, Dialog, IconLabel, Notice } from '../layouts/ui';
import Icon from '../shop/Icon';
import { designFor, type Candidate, type CandidatePictures } from './candidate';
import { drawCandidateSlip, loadPictures } from './candidateDraw';
import { voterCopy } from './copy';
import { showDate, slipContent, type PerSheet, type Printer, type SlipLang, type Voter } from './model';
import { drawSlip, loadSlipFonts } from './slip';

/** Whether the shop may work with voter data now, and if not, why. Deleting is always allowed. */
export type Gate = { allowed: boolean; planRunning: boolean; state: 'active' | 'scheduled' | 'expired' | 'revoked' | null; validTo: string | null };

/** A voter list as the lists tables show it. */
export type ListRow = {
    id: number; title: string; note: string | null; area: string; count: number; centreId: number | null; centre: string | null;
    showUrl: string; editUrl: string; deleteUrl: string; csvUrl: string; fileUrl: string | null; makeUrl: string;
};

/** The words, the language and how numbers and dates are written on the voter slip pages. */
export function useVoter() {
    const { locale } = usePage<SharedProps>().props;
    const tag = locale === 'bn' ? 'bn-BD' : 'en-BD';

    return {
        locale,
        copy: voterCopy[locale],
        number: (value: number) => new Intl.NumberFormat(tag).format(value),
        day: (date: string) => showDate(date, locale),
        /** A moment the database wrote, which is in UTC, as a day and a time here. */
        moment: (at: string) => new Intl.DateTimeFormat(tag, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' }).format(new Date(at.replace(' ', 'T') + 'Z')),
    };
}

/** Every voter slip page: a way back, the heading with its actions, what just happened and why work is stopped. */
export function VoterPage({ title, subtitle, back, actions, gate, children }: {
    title: string; subtitle?: ReactNode; back?: string; actions?: ReactNode; gate?: Gate; children: ReactNode;
}) {
    const { status } = usePage<SharedProps>().props;
    const { copy } = useVoter();

    return (
        <ShopLayout title={title} showTitle={false}>
            <div className="space-y-4">
                {back !== undefined && (
                    <Link href={back} className={'inline-flex items-center gap-2 ' + buttonClass('secondary')}><Icon name="back" />{copy.common.back}</Link>
                )}
                <PageHeader title={title} subtitle={subtitle} actions={actions} />
                {status && <Notice tone="success">{status}</Notice>}
                {gate && !gate.allowed && <Notice tone="error">{gate.planRunning && gate.state !== 'active' && gate.state !== null ? copy.gate[gate.state] : copy.gate.noPlan}</Notice>}
                {children}
            </div>
        </ShopLayout>
    );
}

export { deleteRecord, Facts, FileLink, FormFooter, IconAction, LinkButton, RowActions } from '../layouts/page';

/** What can be downloaded of one list: the file it was read from, and its voters as a table. */
export function DownloadDialog({ list, onClose }: { list: ListRow; onClose: () => void }) {
    const { copy } = useVoter();

    return (
        <Dialog onClose={onClose} labelledBy="download-title">
            <h2 id="download-title" className="text-xl font-bold text-ink">{copy.lists.downloadTitle}</h2>
            <p className="mt-1 text-muted wrap-anywhere">{list.title}</p>
            <div className="mt-4 flex flex-col gap-2">
                <FileLink href={list.csvUrl} variant="primary">{copy.lists.csv}</FileLink>
                {list.fileUrl !== null && <FileLink href={list.fileUrl}>{copy.lists.original}</FileLink>}
                <Button variant="secondary" onClick={onClose}><IconLabel icon="close">{copy.common.close}</IconLabel></Button>
            </div>
        </Dialog>
    );
}

/** What links a field to what is wrong with it. */
export function invalid(id: string, error: string | undefined) {
    return { 'aria-invalid': error !== undefined, 'aria-describedby': error === undefined ? undefined : id + '-error' };
}

/** A candidate's pictures, fetched on their own so that lists stay small. Null until they have arrived. */
export function usePictures(url: string | null): CandidatePictures | null {
    const http = useHttp<Record<string, string>, CandidatePictures>({});
    const [pictures, setPictures] = useState<{ url: string; found: CandidatePictures } | null>(null);

    useEffect(() => {
        if (url === null) return;
        let current = true;
        http.get(url).then((found) => {
            if (current && found) setPictures({ url, found });
        }).catch(() => undefined);

        return () => {
            current = false;
        };
        // `http` is a new object on every render; only a change of address asks again.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [url]);

    return pictures !== null && pictures.url === url ? pictures.found : null;
}

/**
 * How one slip will look. It is drawn by the same code that draws the PDF. `candidate` must keep its identity between
 * renders, so the pictures are not read again for every keystroke elsewhere.
 */
export function SlipPreview({ voter, lang, size, candidate = null, election = '', date = '', printer = null, label }: {
    voter: Voter; lang: SlipLang; size: PerSheet; candidate?: Candidate | null; election?: string; date?: string; printer?: Printer | null; label: string;
}) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const drawn = JSON.stringify([voter, printer]);

    useEffect(() => {
        let current = true;
        (async () => {
            await loadSlipFonts();
            // Drawn aside first, so a slower earlier drawing can never land on top of a later one.
            const sheet = document.createElement('canvas');
            if (candidate === null) {
                drawSlip(sheet, slipContent(voter, lang, election, date, printer), size);
            } else {
                drawCandidateSlip(sheet, designFor(candidate.design, size), candidate, await loadPictures(candidate), voter, lang, date, printer);
            }
            const shown = canvas.current;
            if (!current || shown === null) return;
            shown.width = sheet.width;
            shown.height = sheet.height;
            shown.getContext('2d')?.drawImage(sheet, 0, 0);
        })();

        return () => {
            current = false;
        };
        // `drawn` stands for the voter and the printer's line, which are new objects on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [drawn, lang, size, candidate, election, date]);

    return <canvas ref={canvas} role="img" aria-label={label} className="mx-auto block h-auto max-h-96 w-auto max-w-full rounded-control border border-line bg-white" />;
}
