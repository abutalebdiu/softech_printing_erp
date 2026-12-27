import type { ReactNode } from 'react';
import Icon, { type IconName } from '../shop/Icon';

/*
 * Small shared building blocks. Each one keeps the exact classes the pages were already
 * repeating, so moving a page onto it must not change how it looks.
 */

export type NoticeTone = 'success' | 'error' | 'neutral';

const noticeTone: Record<NoticeTone, { role: 'status' | 'alert'; style: string }> = {
    success: { role: 'status', style: 'rounded-lg bg-emerald-50 p-3 text-emerald-900' },
    error: { role: 'alert', style: 'rounded-lg bg-red-50 p-3 text-red-800' },
    neutral: { role: 'status', style: 'rounded-lg bg-slate-100 p-3' },
};

/** A boxed message. Errors are announced at once (alert); everything else politely (status). */
export function Notice({ tone, spaced = false, className = '', children }: { tone: NoticeTone; spaced?: boolean; className?: string; children: ReactNode }) {
    const { role, style } = noticeTone[tone];

    return <p role={role} className={[spaced ? 'mb-4' : '', style, className].filter(Boolean).join(' ')}>{children}</p>;
}

export type BadgeTone = 'neutral' | 'info' | 'success' | 'muted' | 'warning' | 'danger';

const badgeTone: Record<BadgeTone, string> = {
    neutral: 'bg-slate-100 text-slate-900 ring-slate-300',
    info: 'bg-blue-50 text-blue-900 ring-blue-300',
    success: 'bg-emerald-50 text-emerald-900 ring-emerald-300',
    muted: 'bg-slate-50 text-slate-700 ring-slate-300',
    warning: 'bg-amber-50 text-amber-950 ring-amber-400',
    danger: 'bg-red-50 text-red-900 ring-red-300',
};

/** The picture that goes with a tone, so a badge is not told apart by colour alone. The other tones have none. */
const badgeIcon: Partial<Record<BadgeTone, IconName>> = { success: 'check', warning: 'alert', danger: 'alert', info: 'info' };

/** A short status pill. The meaning is always carried by the text; the icon and the colour only help to see it. */
export function StatusBadge({ tone, children, className = '' }: { tone: BadgeTone; children: ReactNode; className?: string }) {
    const icon = badgeIcon[tone];

    return (
        <span className={'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ring-1 ' + badgeTone[tone] + (className ? ' ' + className : '')}>
            {icon && <Icon name={icon} className="size-4 shrink-0" />}
            {children}
        </span>
    );
}

/** A button or link label with a picture in front of it. The picture is decoration; the words say what it does. */
export function IconLabel({ icon, children }: { icon: IconName; children: ReactNode }) {
    return <span className="inline-flex items-center gap-2"><Icon name={icon} className="size-5 shrink-0" />{children}</span>;
}

/** What a list shows when there is nothing to list yet, with an optional way to start. */
export function EmptyState({ message, action }: { message: string; action?: ReactNode }) {
    return (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-5">
            <p className={action ? 'mb-3 text-slate-700' : 'text-slate-700'}>{message}</p>
            {action}
        </div>
    );
}
