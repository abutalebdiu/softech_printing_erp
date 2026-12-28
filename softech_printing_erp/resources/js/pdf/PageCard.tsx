/** One listed page, large: what it looks like, which file it goes into, and what can be done with it. */
import Icon, { type IconName } from '../shop/Icon';
import { pdfCopy } from './copy';
import { PageThumbnail } from './PagePreview';
import type { PageEntry } from './pages';
import type { Box } from './redact';

/** `chip` names the file on a card and in the list of files; `edge` frames the card in the same colour. */
export type Tone = { chip: string; edge: string };

const tool = 'relative grid h-11 w-10 sm:w-11 place-items-center rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-40';

export default function PageCard({ locale, page, place, last, tag, tone, faded, url, boxes, busy, editing, onView, onInclude, onMove, onRotate, onBlackOut, onRemove }: {
    locale: 'bn' | 'en'; page: PageEntry; place: number; last: boolean; tag: string; tone: Tone; faded: boolean;
    url: string | undefined; boxes: Box[]; busy: boolean; editing: boolean;
    onView: () => void; onInclude: (included: boolean) => void; onMove: (to: -1 | 1) => void;
    onRotate: () => void; onBlackOut: () => void; onRemove: () => void;
}) {
    const copy = pdfCopy[locale];
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const position = numbers.format(place);
    const rotation = (((page.kind === 'pdf' ? page.originalRotation : 0) + page.rotation) % 360 + 360) % 360;
    const button = (icon: IconName, label: string, onClick: () => void, disabled = false) => (
        <button type="button" className={tool} disabled={busy || disabled} aria-label={label + ' · ' + position} title={label} onClick={onClick}>
            <Icon name={icon} />
        </button>
    );

    return (
        <li data-page={place} className={'flex min-w-0 flex-col gap-2 rounded-xl border-2 bg-white p-1.5 sm:p-2 ' + tone.edge}>
            <div className="flex flex-wrap items-center gap-x-2">
                {tag && <span data-tag className={'min-w-0 rounded-md px-2 py-0.5 text-sm font-semibold wrap-anywhere text-white ' + tone.chip}>{tag}</span>}
                <label className="ms-auto inline-flex min-h-11 items-center gap-1.5 text-sm">
                    <input type="checkbox" checked={page.included} disabled={busy} aria-label={copy.include + ' · ' + position}
                        className="size-5 accent-blue-700" onChange={(event) => onInclude(event.currentTarget.checked)} />
                    {copy.keep}
                </label>
            </div>
            <button type="button" disabled={busy} onClick={onView} aria-label={copy.enlarge + ' · ' + position}
                className={'block cursor-zoom-in rounded-md focus-visible:outline-2 focus-visible:outline-blue-700 ' + (faded ? 'opacity-40' : '')}>
                <PageThumbnail url={url} rotation={page.rotation} boxes={boxes} />
            </button>
            <p className="text-sm wrap-anywhere text-slate-600">
                <span className="text-base font-bold tabular-nums text-slate-900">{position}</span>{' · '}<bdi>{page.name}</bdi>
                {page.kind === 'pdf' ? ' · ' + copy.page + ' ' + numbers.format(page.index + 1) : ' · A4'}
                {rotation ? ' · ' + numbers.format(rotation) + '°' : ''}
            </p>
            <div className="mt-auto flex flex-wrap justify-center gap-1">
                {button('back', copy.up, () => onMove(-1), place === 1)}
                {button('forward', copy.down, () => onMove(1), last)}
                {button('rotate', copy.rotate, onRotate)}
                <button type="button" className={tool} disabled={busy} data-black-out={place} aria-label={copy.blackOut + ' · ' + position}
                    title={copy.blackOut} aria-haspopup="dialog" aria-expanded={editing} onClick={onBlackOut}>
                    <Icon name="cover" />
                    {boxes.length > 0 && <span className="absolute -top-1.5 -right-1.5 grid min-w-5 place-items-center rounded-full bg-black px-1 text-xs font-bold text-white">{numbers.format(boxes.length)}</span>}
                </button>
                {button('trash', copy.remove, onRemove)}
            </div>
        </li>
    );
}
