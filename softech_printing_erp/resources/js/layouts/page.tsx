import { Link, router, usePage } from '@inertiajs/react';
import type { KeyboardEvent, ReactNode } from 'react';
import Icon, { type IconName } from '../shop/Icon';
import type { SharedProps } from './chrome';
import { askConfirm } from './confirm';
import { Button, buttonClass, chipLink, IconLabel, type ButtonVariant } from './ui';

/*
 * The parts every page is put together from, so that one page works like the next: a way back above the heading, the
 * page's one main action beside it, tabs as pills, the same icons for the same actions in every table row, and Cancel
 * and Save kept in reach at the foot of a long form. Every action shows a picture and carries its words.
 */

const words = {
    bn: { back: 'ফিরে যান', cancel: 'বাতিল', save: 'সেভ করুন', saving: 'সেভ হচ্ছে…' },
    en: { back: 'Back', cancel: 'Cancel', save: 'Save', saving: 'Saving…' },
};

function useWords() {
    return words[usePage<SharedProps>().props.locale];
}

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ';

/** A link that looks like a button and carries an icon. */
export function LinkButton({ href, icon, variant = 'secondary', children }: { href: string; icon: IconName; variant?: ButtonVariant; children: ReactNode }) {
    return <Link href={href} className={'inline-flex items-center justify-center gap-2 ' + focus + buttonClass(variant)}><Icon name={icon} />{children}</Link>;
}

/** A file the server hands over. It is an ordinary link, so the browser saves it and the page stays. */
export function FileLink({ href, icon = 'download', variant = 'secondary', children }: { href: string; icon?: IconName; variant?: ButtonVariant; children: ReactNode }) {
    return <a href={href} download className={'inline-flex items-center justify-center gap-2 ' + focus + buttonClass(variant)}><Icon name={icon} />{children}</a>;
}

/** The way back to where the page was opened from. It sits above the heading. */
export function BackLink({ href, label }: { href: string; label?: string }) {
    const copy = useWords();

    return <div className="mb-3 print:hidden"><LinkButton href={href} icon="back">{label ?? copy.back}</LinkButton></div>;
}

const iconBox = 'inline-flex size-11 shrink-0 items-center justify-center rounded-control border border-line bg-white disabled:opacity-50 ' + focus;

/**
 * One action of a table row: an icon whose name is read out and shown on hover. `href` opens a page, `onClick` does
 * something here. `newTab` and `download` are for a file or another site.
 */
export function IconAction({ icon, label, href, onClick, danger = false, disabled = false, newTab = false, download = false }: {
    icon: IconName; label: string; href?: string; onClick?: () => void; danger?: boolean; disabled?: boolean; newTab?: boolean; download?: boolean;
}) {
    const className = iconBox + (danger ? 'text-danger hover:border-danger' : 'text-blue-800 hover:border-blue-700');
    if (href === undefined) {
        return <button type="button" title={label} aria-label={label} className={className} disabled={disabled} onClick={onClick}><Icon name={icon} /></button>;
    }

    return newTab || download
        ? <a href={href} title={label} aria-label={label} className={className} download={download || undefined} {...(newTab ? { target: '_blank', rel: 'noopener' } : {})}><Icon name={icon} /></a>
        : <Link href={href} title={label} aria-label={label} className={className}><Icon name={icon} /></Link>;
}

export function RowActions({ children }: { children: ReactNode }) {
    return <span className="inline-flex flex-wrap justify-end gap-1.5">{children}</span>;
}

/** Asks first, then sends the change (archive, suspend, close). */
export async function confirmPost(url: string, message: string, { danger = true }: { danger?: boolean } = {}): Promise<void> {
    if (await askConfirm(message, { danger })) router.post(url, {}, { preserveScroll: true });
}

/** Asks first, then deletes. */
export async function deleteRecord(url: string, message: string): Promise<void> {
    if (await askConfirm(message, { danger: true })) router.delete(url, { preserveScroll: true });
}

export type Tab = { href: string; label: ReactNode; icon: IconName; current: boolean; data?: Record<string, string> };

/** The parts or the states of one list, as pills. The one being shown is filled. */
export function Tabs({ label, tabs, className = '' }: { label: string; tabs: (Tab | null)[]; className?: string }) {
    return (
        <nav aria-label={label} className={'flex flex-wrap gap-2 print:hidden ' + className}>
            {tabs.map((tab) => tab && (
                <Link key={tab.href + JSON.stringify(tab.data ?? {})} href={tab.href} data={tab.data} aria-current={tab.current ? 'page' : undefined} className={chipLink + ' gap-2'}>
                    <Icon name={tab.icon} className="size-5 shrink-0" />{tab.label}
                </Link>
            ))}
        </nav>
    );
}

export type PanelTab<K extends string> = { id: K; label: string; icon: IconName };

/**
 * The parts of one page as tabs, switched without leaving it. The page keeps every panel and hides the others, so what
 * was typed in one is still there on return. A panel is `id="panel-{id}"`, labelled by `tab-{id}`; where the tabs only
 * change what one panel shows, `panel` names it.
 */
export function PanelTabs<K extends string>({ label, tabs, current, onChange, panel }: { label: string; tabs: PanelTab<K>[]; current: K; onChange: (id: K) => void; panel?: string }) {
    function keys(event: KeyboardEvent, index: number) {
        const to = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
        if (to === undefined) return;
        event.preventDefault();
        const next = tabs[(to + tabs.length) % tabs.length];
        onChange(next.id);
        document.getElementById('tab-' + next.id)?.focus();
    }

    return (
        <div role="tablist" aria-label={label} className="flex flex-wrap gap-2 print:hidden">
            {tabs.map((tab, index) => (
                <button key={tab.id} type="button" role="tab" id={'tab-' + tab.id} aria-selected={tab.id === current} aria-controls={panel ?? 'panel-' + tab.id}
                    tabIndex={tab.id === current ? 0 : -1} className={chipLink + ' gap-2 aria-selected:border-blue-700 aria-selected:bg-blue-700 aria-selected:text-white'}
                    onClick={() => onChange(tab.id)} onKeyDown={(event) => keys(event, index)}>
                    <Icon name={tab.icon} className="size-5 shrink-0" />{tab.label}
                </button>
            ))}
        </div>
    );
}

/** Names beside their values. A row with no value is left out. `narrow` is for a column beside the main one. */
export function Facts({ rows, narrow = false }: { rows: [string, ReactNode][]; narrow?: boolean }) {
    return (
        <dl className={'grid gap-x-6 ' + (narrow ? 'grid-cols-[max-content_minmax(0,1fr)] gap-y-2' : 'gap-y-1 sm:grid-cols-[12rem_1fr] sm:gap-y-2')}>
            {rows.filter(([, value]) => value !== '' && value !== null && value !== undefined).map(([label, value]) => (
                <div key={label} className="contents">
                    <dt className="font-medium text-muted">{label}</dt>
                    <dd className={'min-w-0 break-words text-ink' + (narrow ? '' : ' max-sm:mb-2')}>{value}</dd>
                </div>
            ))}
        </dl>
    );
}

/** Cancel and save, kept in view at the foot of a long form. */
export function FormFooter({ cancel, saving, disabled = false, label, icon = 'check' }: { cancel?: string; saving: boolean; disabled?: boolean; label?: string; icon?: IconName }) {
    const copy = useWords();

    return (
        <div className="sticky bottom-16 z-20 col-span-full flex flex-wrap justify-end gap-2 rounded-card border border-line bg-white p-3 shadow-lift lg:bottom-3 print:hidden">
            {cancel !== undefined && <LinkButton href={cancel} icon="close">{copy.cancel}</LinkButton>}
            <Button type="submit" variant="accent" disabled={saving || disabled}><IconLabel icon={icon}>{saving ? copy.saving : label ?? copy.save}</IconLabel></Button>
        </div>
    );
}
